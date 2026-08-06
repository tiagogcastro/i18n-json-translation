import { processTranslation } from '@/core/processTranslation';
import { generateSummaryMarkdown, saveSummary } from "@/services/report.service";
import { ProcessTranslationResult, TranslateChunkFunction, TranslateOptions } from "@/types";
import { getAllJsonFilesFromLocale } from "@/utils/filesystem.utils";
import fs from "fs-extra";
import path from "path";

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
  context,
  reportOptions,
  OPENAI_API_KEY,
  translateChunk,
}: TranslateOptions & { translateChunk?: TranslateChunkFunction }) {
  const startedAt = new Date();

  const locales = validateLocales(baseLocale, targetLocales);

  let totalAIRequests = 0;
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

    try {
      const result = await processTranslation({
        baseJSON,
        targetLocale: locale,
        baseLocale,
        targetFilePath,
        chunkSize,
        model,
        context,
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
    for (const baseFilePath of baseFiles) {
      let baseJSON: any;

      try {
        baseJSON = await fs.readJson(baseFilePath);
      } catch (baseError: any) {
        console.error(
          `[ai-i18n-translate] Skipping invalid base file ${baseFilePath}: ${baseError.message}`,
        );
        continue;
      }

      const relativePath = path
        .relative(path.join(basePath, baseLocale), baseFilePath)
        .split(path.sep)
        .join("/");

      fileDetails[relativePath] = [];

      for (const locale of locales) {
        const targetFilePath = path.join(basePath, locale, relativePath);
        await processForLocale(baseJSON, locale, targetFilePath, relativePath, fileDetails[relativePath]);
      }
    }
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

    for (const locale of locales) {
      const targetFilePath = path.join(basePath, `${locale}.json`);
      await processForLocale(baseJSON, locale, targetFilePath, fileName, fileDetails[fileName]);
    }
  }

  const executionTime = ((Date.now() - startedAt.getTime()) / 1000).toFixed(2) + "s";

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
