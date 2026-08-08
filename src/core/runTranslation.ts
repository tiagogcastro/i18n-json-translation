import { processTranslation } from '@/core/processTranslation';
import { generateSummaryMarkdown, saveSummary } from "@/services/report.service";
import { loadTranslationCache, saveTranslationCache } from "@/services/cache.service";
import { ProcessTranslationResult, TranslateChunkFunction, TranslateOptions } from "@/types";
import { getAllJsonFilesFromLocale } from "@/utils/filesystem.utils";
import { mapPool } from "@/utils/concurrency.utils";
import fs from "fs-extra";
import { exec } from "child_process";
import { promisify } from "util";
import path from "path";

const execAsync = promisify(exec);

/**
 * Validates locale strings to prevent path traversal and duplicate work.
 * Locales are used as filesystem path segments, so only safe characters
 * are accepted.
 */
const LOCALE_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

const validateLocales = (baseLocale: string, targetLocales: string[]): string[] => {
  if (!LOCALE_PATTERN.test(baseLocale)) {
    throw new Error(`Invalid baseLocale "${baseLocale}". Only [a-zA-Z0-9_-] allowed.`);
  }

  const seen = new Set<string>();
  const deduped: string[] = [];

  for (const locale of targetLocales) {
    if (!LOCALE_PATTERN.test(locale)) {
      throw new Error(`Invalid targetLocale "${locale}". Only [a-zA-Z0-9_-] allowed.`);
    }
    if (locale === baseLocale) {
      console.warn(`[ai-i18n-translate] Skipping targetLocale "${locale}" (equals baseLocale).`);
      continue;
    }
    if (seen.has(locale)) {
      console.warn(`[ai-i18n-translate] Skipping duplicate targetLocale "${locale}".`);
      continue;
    }
    seen.add(locale);
    deduped.push(locale);
  }

  return deduped;
};

export async function runTranslation({
  baseLocale,
  targetLocales,
  model,
  basePath,
  chunkSize = 10,
  parallelLocales = 1,
  parallelFiles = 1,
  context,
  reportOptions,
  OPENAI_API_KEY,
  translateChunk,
  cache = true,
  dryRun = false,
  maxRetries = 0,
  retryBaseDelayMs = 1000,
  gitDiff = false,
  validate = false,
  onProgress,
}: TranslateOptions & { translateChunk?: TranslateChunkFunction }) {
  const startedAt = new Date();

  if (cache) {
    await loadTranslationCache(basePath);
  }

  const locales = validateLocales(baseLocale, targetLocales);

  let totalAIRequests = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalTokens = 0;
  let totalCachedPromptTokens = 0;
  let totalKeysAdded = 0;
  let totalKeysRemoved = 0;
  let totalKeysFallback = 0;
  let totalFilesProcessed = 0;
  let totalBaseFiles = 0;
  let totalModifiedFiles = 0;
  let totalSyncedFiles = 0;
  let totalErrors = 0;

  const fileDetails: Record<string, any> = {};

  const baseLocaleFolder = path.join(basePath, baseLocale);
  const baseLocaleFile = path.join(basePath, `${baseLocale}.json`);

  const isFolderMode = await fs.pathExists(baseLocaleFolder);
  const isFileMode = await fs.pathExists(baseLocaleFile);

  if (!isFolderMode && !isFileMode) {
    throw new Error(`Base locale "${baseLocale}" not found in ${basePath}`);
  }

  if (isFolderMode && isFileMode) {
    console.warn(
      `[ai-i18n-translate] Both a "${baseLocale}/" folder and "${baseLocale}.json" exist — using folder mode and ignoring the standalone file.`,
    );
  }

  const effectiveFolderMode = isFolderMode;
  const effectiveFileMode = isFolderMode ? false : isFileMode;

  let totalToProcess = 0;
  let baseFiles: string[] = [];

  if (effectiveFolderMode) {
    baseFiles = await getAllJsonFilesFromLocale({ basePath, locale: baseLocale });
    baseFiles.sort();

    if (gitDiff) {
      try {
        const { stdout } = await execAsync("git diff --name-only HEAD", {
          cwd: basePath,
        });
        const changedFiles = new Set(
          stdout
            .trim()
            .split("\n")
            .filter(Boolean)
            .map((f) => path.resolve(basePath, f)),
        );

        baseFiles = baseFiles.filter((file) => changedFiles.has(file));

        if (baseFiles.length === 0) {
          console.log("[ai-i18n-translate] No changed base files detected (git diff). Nothing to do.");
          return;
        }

        console.log(
          `[ai-i18n-translate] git-diff mode: filtered from ${baseFiles.length} changed files.`,
        );
      } catch (gitError: any) {
        console.warn(
          `[ai-i18n-translate] Could not run git diff: ${gitError.message}. Falling back to all files.`,
        );
      }
    }
    totalBaseFiles += baseFiles.length;
    totalToProcess += baseFiles.length * locales.length;
  }

  if (effectiveFileMode) {
    totalBaseFiles += 1;
    totalToProcess += locales.length;
  }

  let currentProgress = 0;

  const handleResult = (result: ProcessTranslationResult) => {
    totalAIRequests += result.aiRequests;
    totalPromptTokens += result.promptTokens ?? 0;
    totalCompletionTokens += result.completionTokens ?? 0;
    totalTokens += result.totalTokens ?? 0;
    totalCachedPromptTokens += result.cachedPromptTokens ?? 0;
    totalKeysAdded += result.keysAdded;
    totalKeysRemoved += result.keysRemoved;
    totalKeysFallback += result.keysFallback ?? 0;
    totalFilesProcessed++;

    if (result.error) {
      totalErrors++;
    } else if (result.modified) {
      totalModifiedFiles++;
    } else {
      totalSyncedFiles++;
    }
  };

  const processForLocale = async (
    baseJSON: any,
    locale: string,
    targetFilePath: string,
    relativeDisplayPath: string,
    detailsList: any[],
  ) => {
    currentProgress++;
    console.log(`\n[${currentProgress}/${totalToProcess}] ${locale}/${relativeDisplayPath}`);

    if (onProgress) {
      onProgress({ current: currentProgress, total: totalToProcess, file: relativeDisplayPath, locale });
    }

    try {
      const result = await processTranslation({
        baseJSON,
        targetLocale: locale,
        baseLocale,
        targetFilePath,
        chunkSize,
        model,
        context,
        cache,
        dryRun,
        maxRetries,
        retryBaseDelayMs,
        validate,
        OPENAI_API_KEY,
        translateChunk,
      });

      handleResult(result);

      const statusText = result.error
        ? `Error: ${result.error}`
        : !result.modified
          ? "Already synced"
          : `Updated (+${result.keysAdded}${result.keysRemoved ? ` / -${result.keysRemoved}` : ""}${result.keysFallback ? ` / fallback:${result.keysFallback}` : ""})`;

      console.log(`- **${locale}:** ${locale}/${relativeDisplayPath} - ${statusText} total ${result.finalTotal}/${result.baseTotal}`);

      detailsList.push({
        locale,
        targetPath: `${locale}/${relativeDisplayPath}`,
        modified: result.modified,
        keysAdded: result.keysAdded,
        keysRemoved: result.keysRemoved,
        keysFallback: result.keysFallback ?? 0,
        baseTotal: result.baseTotal,
        finalTotal: result.finalTotal,
        error: result.error,
      });
    } catch (runError: any) {
      totalErrors++;
      totalFilesProcessed++;

      const message = `Failed to process: ${runError.message}`;
      console.error(`- **${locale}:** ${locale}/${relativeDisplayPath} - ${message}`);

      detailsList.push({
        locale,
        targetPath: `${locale}/${relativeDisplayPath}`,
        modified: false,
        keysAdded: 0,
        keysRemoved: 0,
        keysFallback: 0,
        baseTotal: 0,
        finalTotal: 0,
        error: message,
      });
    }
  };

  if (effectiveFolderMode) {
    await mapPool(baseFiles, parallelFiles, async (baseFilePath) => {
      let baseJSON: any;

      try {
        baseJSON = await fs.readJson(baseFilePath);
      } catch (baseError: any) {
        console.error(
          `[ai-i18n-translate] Skipping invalid base file ${baseFilePath}: ${baseError.message}`,
        );
        return;
      }

      const relativePath = path
        .relative(path.join(basePath, baseLocale), baseFilePath)
        .split(path.sep)
        .join("/");

      fileDetails[relativePath] = [];

      await mapPool(locales, parallelLocales, async (locale) => {
        const targetFilePath = path.join(basePath, locale, relativePath);
        await processForLocale(baseJSON, locale, targetFilePath, relativePath, fileDetails[relativePath]);
      });
    });
  }

  if (effectiveFileMode) {
    let baseJSON: any;

    try {
      baseJSON = await fs.readJson(baseLocaleFile);
    } catch (baseError: any) {
      throw new Error(`Invalid base locale file ${baseLocaleFile}: ${baseError.message}`);
    }

    const fileName = `${baseLocale}.json`;
    fileDetails[fileName] = [];

    await mapPool(locales, parallelLocales, async (locale) => {
      const targetFilePath = path.join(basePath, `${locale}.json`);
      await processForLocale(baseJSON, locale, targetFilePath, fileName, fileDetails[fileName]);
    });
  }

  const executionTime = ((Date.now() - startedAt.getTime()) / 1000).toFixed(2) + "s";

  if (cache) {
    await saveTranslationCache();
  }

  if (reportOptions?.enabled) {
    const markdown = generateSummaryMarkdown({
      startedAt,
      baseLocale,
      basePath,
      model,
      chunkSize,
      totalBaseFiles,
      totalLocales: locales.length,
      totalFilesProcessed,
      totalAIRequests,
      totalPromptTokens,
      totalCompletionTokens,
      totalTokens,
      totalCachedPromptTokens,
      totalModifiedFiles,
      totalSyncedFiles,
      totalKeysAdded,
      totalKeysRemoved,
      totalKeysFallback,
      totalErrors,
      executionTime,
      details: fileDetails,
    });

    console.log("\n\n" + markdown);
    await saveSummary(markdown, reportOptions.outputPath);
  }
}
