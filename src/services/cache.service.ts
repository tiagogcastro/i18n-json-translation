import crypto from "crypto";
import fs from "fs-extra";
import path from "path";

type CacheStore = Record<string, Record<string, string>>;

let cacheStore: CacheStore | null = null;
let cacheFilePath: string | null = null;

const hashSource = (text: string): string => {
  return crypto.createHash("md5").update(text).digest("hex");
};

const localeKey = (from: string, to: string): string => `${from}:${to}`;

export const loadTranslationCache = async (basePath: string): Promise<void> => {
  cacheFilePath = path.join(basePath, ".i18ntranslate-cache.json");

  try {
    if (await fs.pathExists(cacheFilePath)) {
      cacheStore = await fs.readJson(cacheFilePath);
    }
  } catch {
    console.warn(
      `[ai-i18n-translate] Could not read translation cache at ${cacheFilePath}, starting fresh.`,
    );
  }

  if (!cacheStore) {
    cacheStore = {};
  }
};

export const saveTranslationCache = async (): Promise<void> => {
  if (!cacheFilePath || !cacheStore) {
    return;
  }

  await fs.ensureDir(path.dirname(cacheFilePath));
  await fs.writeJson(cacheFilePath, cacheStore, { spaces: 2 });
};

export const lookupCache = (
  from: string,
  to: string,
  sourceText: string,
): string | undefined => {
  if (!cacheStore) {
    return undefined;
  }

  const key = localeKey(from, to);
  const localeCache = cacheStore[key];
  if (!localeCache) {
    return undefined;
  }

  return localeCache[hashSource(sourceText)];
};

export const addToCache = (
  from: string,
  to: string,
  sourceText: string,
  translatedText: string,
): void => {
  if (!cacheStore) {
    return;
  }

  const key = localeKey(from, to);

  if (!cacheStore[key]) {
    cacheStore[key] = {};
  }

  cacheStore[key][hashSource(sourceText)] = translatedText;
};

export const clearTranslationCache = (): void => {
  cacheStore = {};
};
