import { openAITranslateChunk } from "@/services/openai/openai.service";
import { lookupCache, addToCache } from "@/services/cache.service";
import { validateTranslation, ValidationWarning } from "@/core/validateTranslation";
import {
  JsonValue,
  ProcessTranslationRequest,
  ProcessTranslationResult,
  TranslateChunkFunction
} from "@/types";
import { flattenJSON, unflattenJSON } from "@/utils/json.utils";
import { getCachedPrompt } from "@/utils/promptCache.utils";
import fs from "fs-extra";
import path from "path";
import { buildDefaultSystemPrompt } from "./buildDefaultSystemPrompt";

const readJsonTolerant = async (filePath: string): Promise<any> => {
  if (!(await fs.pathExists(filePath))) {
    return {};
  }

  try {
    return await fs.readJson(filePath);
  } catch (error: any) {
    console.warn(`[ai-i18n-translate] Ignoring invalid JSON at ${filePath}: ${error.message}`);
    return {};
  }
};

const fillMissingChunkKeys = (
  translated: Record<string, JsonValue>,
  chunkKeys: string[],
  baseFlat: Record<string, JsonValue>,
): { merged: Record<string, JsonValue>; fallbacks: number } => {
  let fallbacks = 0;

  for (const key of chunkKeys) {
    if (!(key in translated)) {
      translated[key] = baseFlat[key];
      fallbacks++;
    }
  }

  return { merged: translated, fallbacks };
};

interface ChunkAIResult {
  translated: Record<string, JsonValue>;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number; cachedPromptTokens?: number };
  error?: string;
}

async function callAIForChunk(
  translateFn: TranslateChunkFunction,
  params: {
    model: string;
    texts: Record<string, JsonValue>;
    systemPrompt: string;
    OPENAI_API_KEY?: string;
    baseLocale: string;
    targetLocale: string;
    context?: string;
    uncachedKeys: string[];
    chunkObject: Record<string, JsonValue>;
  },
  maxRetries: number,
  retryBaseDelayMs: number,
  targetLocale: string,
  cache: boolean,
  baseLocale: string,
): Promise<ChunkAIResult> {
  const { uncachedKeys, chunkObject } = params;

  const translated: Record<string, JsonValue> = {};
  let usage: ChunkAIResult["usage"] | undefined;
  let lastError: any;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      const delay = retryBaseDelayMs * Math.pow(2, attempt - 1);
      console.warn(
        `[ai-i18n-translate] Retry ${attempt}/${maxRetries} for ${targetLocale} after ${delay}ms: ${lastError?.message}`,
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    try {
      const result = await translateFn({
        model: params.model,
        texts: params.texts,
        systemPrompt: params.systemPrompt,
        OPENAI_API_KEY: params.OPENAI_API_KEY,
        from: params.baseLocale,
        to: params.targetLocale,
        context: params.context,
      });

      const resolved = result as Record<string, any>;
      const translations = "translations" in resolved ? resolved.translations : result;

      if (!translations || typeof translations !== "object" || Array.isArray(translations)) {
        lastError = new Error("translateChunk returned a non-object value");
        if (attempt === maxRetries) {
          return { translated, error: lastError.message };
        }
        continue;
      }

      if (!usage) {
        usage = "usage" in resolved ? resolved.usage : undefined;
      }

      for (const key of Object.keys(translations)) {
        if (uncachedKeys.includes(key)) {
          const sourceValue = chunkObject[key];
          const translatedValue = translations[key] as JsonValue;

          translated[key] = translatedValue;

          if (cache && typeof sourceValue === "string" && typeof translatedValue === "string") {
            addToCache(baseLocale, targetLocale, sourceValue, translatedValue);
          }
        }
      }

      const missingFromResponse = uncachedKeys.filter((k) => !(k in translated));

      if (missingFromResponse.length > 0) {
        lastError = new Error(
          `${missingFromResponse.length}/${uncachedKeys.length} keys missing from AI response`,
        );
        if (attempt === maxRetries) {
          console.warn(
            `[ai-i18n-translate] ${targetLocale}: ${missingFromResponse.length} keys still missing after ${maxRetries + 1} attempts — using fallback`,
          );
        }
        continue;
      }

      return { translated, usage };
    } catch (apiError: any) {
      lastError = apiError;
      if (attempt === maxRetries) {
        return { translated, error: apiError.message };
      }
    }
  }

  return { translated, usage, error: lastError?.message ?? "Unknown error" };
}

export async function processTranslation({
  baseJSON,
  targetLocale,
  baseLocale,
  targetFilePath,
  chunkSize,
  model,
  context,
  OPENAI_API_KEY,
  translateChunk,
  cache = true,
  dryRun = false,
  maxRetries = 0,
  retryBaseDelayMs = 1000,
  validate = false,
}: ProcessTranslationRequest & {
  translateChunk?: TranslateChunkFunction;
}): Promise<ProcessTranslationResult> {
  const safeChunkSize = !chunkSize || chunkSize < 1 ? 10 : Math.floor(chunkSize);

  let aiRequests = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let cachedPromptTokens = 0;
  let keysAdded = 0;
  let keysRemoved = 0;
  let keysFallback = 0;
  let error: string | undefined;

  await fs.ensureDir(path.dirname(targetFilePath));

  const baseFlat = flattenJSON(baseJSON);

  const targetJSON = await readJsonTolerant(targetFilePath);
  const targetFlat = flattenJSON(targetJSON);

  Object.keys(targetFlat).forEach((key) => {
    if (!(key in baseFlat)) {
      delete targetFlat[key];
      keysRemoved++;
    }
  });

  // Auto-correct: keys where target still equals base (previous fallbacks) → force retranslation
  let autoFixedFallbacks = 0;
  Object.keys(targetFlat).forEach((key) => {
    if (
      key in baseFlat &&
      typeof targetFlat[key] === "string" &&
      targetFlat[key] === baseFlat[key]
    ) {
      delete targetFlat[key];
      autoFixedFallbacks++;
    }
  });

  if (autoFixedFallbacks > 0) {
    console.log(
      `[ai-i18n-translate] ${targetLocale}: auto-correcting ${autoFixedFallbacks} previous fallback keys`,
    );
  }

  const missingKeys = Object.keys(baseFlat).filter(
    (key) => !(key in targetFlat),
  );

  const translateFn = translateChunk ?? openAITranslateChunk;

  for (let i = 0; i < missingKeys.length; i += safeChunkSize) {
    const chunkKeys = missingKeys.slice(i, i + safeChunkSize);

    const chunkObject: Record<string, JsonValue> = {};
    const cachedResults: Record<string, JsonValue> = {};
    const uncachedKeys: string[] = [];

    chunkKeys.forEach((key) => {
      const sourceValue = baseFlat[key];
      chunkObject[key] = sourceValue;

      if (cache && typeof sourceValue === "string") {
        const cached = lookupCache(baseLocale, targetLocale, sourceValue);
        if (cached !== undefined) {
          cachedResults[key] = cached;
          return;
        }
      }

      uncachedKeys.push(key);
    });

    let translated: Record<string, JsonValue> = { ...cachedResults };

    if (uncachedKeys.length > 0) {
      const uncachedChunk: Record<string, JsonValue> = {};
      uncachedKeys.forEach((key) => {
        uncachedChunk[key] = chunkObject[key];
      });

      const systemPrompt = getCachedPrompt(
        `${baseLocale}:${targetLocale}:${context ?? ""}`,
        () =>
          buildDefaultSystemPrompt({
            from: baseLocale,
            to: targetLocale,
            context,
            texts: uncachedChunk,
            useTextsInPrompt: !!translateChunk,
          }),
      );

      const aiResult = await callAIForChunk(
        translateFn,
        {
          model,
          texts: uncachedChunk,
          systemPrompt,
          OPENAI_API_KEY,
          baseLocale,
          targetLocale,
          context,
          uncachedKeys,
          chunkObject,
        },
        maxRetries,
        retryBaseDelayMs,
        targetLocale,
        cache,
        baseLocale,
      );

      if (aiResult.usage) {
        promptTokens += aiResult.usage.promptTokens ?? 0;
        completionTokens += aiResult.usage.completionTokens ?? 0;
        totalTokens += aiResult.usage.totalTokens ?? 0;
        cachedPromptTokens += aiResult.usage.cachedPromptTokens ?? 0;
      }

      Object.assign(translated, aiResult.translated);

      if (aiResult.error && !error) {
        error = aiResult.error;
      }

      aiRequests++;
    }

    const { merged, fallbacks } = fillMissingChunkKeys(translated, chunkKeys, baseFlat);

    keysFallback += fallbacks;

    if (Object.keys(merged).length > 0) {
      Object.assign(targetFlat, merged);
      keysAdded += chunkKeys.length - fallbacks;
    }
  }

  let finalFallbacks = 0;
  Object.keys(baseFlat).forEach((key) => {
    if (!(key in targetFlat)) {
      targetFlat[key] = baseFlat[key];
      finalFallbacks++;
    }
  });

  keysFallback += finalFallbacks;

  const orderedFlat: Record<string, JsonValue> = {};

  Object.keys(baseFlat).forEach((key) => {
    orderedFlat[key] = targetFlat[key];
  });

  if (validate) {
    const warnings: ValidationWarning[] = [];
    for (const key of Object.keys(orderedFlat)) {
      const sourceValue = baseFlat[key];
      const targetValue = orderedFlat[key];

      if (typeof sourceValue === "string" && typeof targetValue === "string" && sourceValue !== targetValue) {
        warnings.push(
          ...validateTranslation(sourceValue, targetValue, key),
        );
      }
    }

    for (const warning of warnings) {
      console.warn(`[ai-i18n-translate] Validation: ${warning.message}`);
    }
  }

  const finalJSON = unflattenJSON({
    flat: orderedFlat,
  });

  if (!dryRun) {
    await fs.writeFile(
      targetFilePath,
      JSON.stringify(finalJSON, null, 2) + "\n",
    );
  }

  return {
    aiRequests,
    promptTokens,
    completionTokens,
    totalTokens,
    cachedPromptTokens,
    keysAdded,
    keysRemoved,
    keysFallback,
    modified: keysAdded > 0 || keysRemoved > 0,
    baseTotal: Object.keys(baseFlat).length,
    finalTotal: Object.keys(orderedFlat).length,
    error,
  };
}
