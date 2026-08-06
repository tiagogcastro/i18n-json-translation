import { openAITranslateChunk } from "@/services/openai/openai.service";
import {
  JsonValue,
  ProcessTranslationRequest,
  ProcessTranslationResult,
  TranslateChunkFunction
} from "@/types";
import { flattenJSON, unflattenJSON } from "@/utils/json.utils";
import fs from "fs-extra";
import path from "path";
import { buildDefaultSystemPrompt } from "./buildDefaultSystemPrompt";

/**
 * Reads a JSON file tolerantly: invalid/empty files are treated as `{}`
 * so a single corrupt target file can never abort an entire multi-locale run.
 */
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

/**
 * Ensures every key the AI was asked to translate actually came back.
 * Any missing key is filled with the base-locale value and tracked in
 * `keysFallback` so it can be surfaced in the report (and re-translated on
 * a future run once the AI prompt/quality improves).
 */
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
}: ProcessTranslationRequest & {
  translateChunk?: TranslateChunkFunction;
}): Promise<ProcessTranslationResult> {
  const safeChunkSize = !chunkSize || chunkSize < 1 ? 10 : Math.floor(chunkSize);

  let aiRequests = 0;
  let keysAdded = 0;
  let keysRemoved = 0;
  let keysFallback = 0;
  let error: string | undefined;

  await fs.ensureDir(path.dirname(targetFilePath));

  const baseFlat = flattenJSON(baseJSON);

  const targetJSON = await readJsonTolerant(targetFilePath);
  const targetFlat = flattenJSON(targetJSON);

  // Remove keys that no longer exist in the base
  Object.keys(targetFlat).forEach((key) => {
    if (!(key in baseFlat)) {
      delete targetFlat[key];
      keysRemoved++;
    }
  });

  const missingKeys = Object.keys(baseFlat).filter(
    (key) => !(key in targetFlat)
  );

  for (let i = 0; i < missingKeys.length; i += safeChunkSize) {
    const chunkKeys = missingKeys.slice(i, i + safeChunkSize);

    const chunkObject: Record<string, JsonValue> = {};

    chunkKeys.forEach((key) => {
      chunkObject[key] = baseFlat[key];
    });

    const systemPrompt = buildDefaultSystemPrompt({
      from: baseLocale,
      to: targetLocale,
      context,
      texts: chunkObject,
      useTextsInPrompt: !!translateChunk
    });

    const translateFn = translateChunk ?? openAITranslateChunk;

    let translated: Record<string, JsonValue>;

    try {
      const raw = await translateFn({
        model,
        texts: chunkObject,
        systemPrompt,
        OPENAI_API_KEY,
        from: baseLocale,
        to: targetLocale,
        context,
      });

      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new Error("translateChunk returned a non-object value");
      }

      // Drop unknown keys (defensive against providers that rename keys),
      // keep only the flat keys we actually requested.
      translated = {};
      for (const key of Object.keys(raw)) {
        if (chunkKeys.includes(key)) {
          translated[key] = raw[key] as JsonValue;
        }
      }
    } catch (chunkError: any) {
      error = `Chunk ${i / safeChunkSize + 1} failed: ${chunkError.message}`;
      translated = {};
    }

    const { merged, fallbacks } = fillMissingChunkKeys(translated, chunkKeys, baseFlat);

    keysFallback += fallbacks;
    aiRequests++;

    if (Object.keys(merged).length > 0) {
      Object.assign(targetFlat, merged);
      keysAdded += chunkKeys.length - fallbacks;
    }
  }

  // Ensure every base key exists in the target (final safety net)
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

  const finalJSON = unflattenJSON({
    flat: orderedFlat,
  });

  await fs.writeFile(
    targetFilePath,
    JSON.stringify(finalJSON, null, 2) + "\n"
  );

  return {
    aiRequests,
    keysAdded,
    keysRemoved,
    keysFallback,
    modified: keysAdded > 0 || keysRemoved > 0,
    baseTotal: Object.keys(baseFlat).length,
    finalTotal: Object.keys(orderedFlat).length,
    error,
  };
}
