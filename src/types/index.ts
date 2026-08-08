export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cachedPromptTokens?: number;
}

export interface TranslationProgress {
  current: number;
  total: number;
  file: string;
  locale: string;
}

export interface ReportOptions {
  enabled: boolean;
  outputPath: string;
}

export interface TranslateOptions {
  baseLocale: string;
  targetLocales: string[];
  model: string;
  basePath: string;
  chunkSize?: number;
  parallelLocales?: number;
  parallelFiles?: number;
  context?: string;
  cache?: boolean;
  dryRun?: boolean;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  gitDiff?: boolean;
  validate?: boolean;
  onProgress?: (progress: TranslationProgress) => void;
  reportOptions?: ReportOptions;
  OPENAI_API_KEY?: string;
}

/**
 * Leaf value that can appear in a JSON translation file.
 * Objects and arrays are flattened into paths; only scalars remain as leaves.
 */
export type JsonValue = string | number | boolean | null;

/**
 * Flat representation of a JSON document:
 * `{ "META.TITLE": "Hello", "FAQ.ITEMS[0].QUESTION": "Why?" }`
 */
export type FlatJSON = Record<string, JsonValue>;

export interface TranslationSummary {
  startedAt: Date;
  baseLocale: string;
  basePath: string;
  model: string;
  chunkSize: number;
  totalBaseFiles: number;
  totalLocales: number;
  totalFilesProcessed: number;
  totalAIRequests: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalTokens: number;
  totalCachedPromptTokens: number;
  totalModifiedFiles: number;
  totalSyncedFiles: number;
  totalKeysAdded: number;
  totalKeysRemoved: number;
  totalKeysFallback: number;
  totalErrors: number;
  executionTime: string;
  details: Record<
    string,
    {
      locale: string;
      targetPath: string;
      modified: boolean;
      keysAdded: number;
      keysRemoved: number;
      keysFallback: number;
      baseTotal: number;
      finalTotal: number;
      error?: string;
    }[]
  >;
}

export interface UnflattenJSONRequest {
  flat: Record<string, JsonValue>;
  original?: any;
}

export interface GetAllJsonFilesFromLocaleRequest {
  basePath: string;
  locale: string;
}

export interface EnsureLocaleFile {
  basePath: string;
  locale: string;
  fileName: string;
}

export interface TranslateChunkRequest {
  model: string;
  texts: Record<string, JsonValue>;
  from: string;
  to: string;
  OPENAI_API_KEY?: string;
  context?: string;
  systemPrompt?: string;
}

export interface ProcessTranslationRequest {
  baseJSON: Record<string, any>;
  targetLocale: string;
  baseLocale: string;
  targetFilePath: string;
  chunkSize: number;
  model: string;
  context?: string;
  cache?: boolean;
  dryRun?: boolean;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  validate?: boolean;
  OPENAI_API_KEY?: string;
}

export interface ProcessTranslationResult {
  aiRequests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cachedPromptTokens: number;
  keysAdded: number;
  keysRemoved: number;
  keysFallback: number;
  modified: boolean;
  baseTotal: number;
  finalTotal: number;
  error?: string;
}

export interface TranslateChunkResult {
  translations: Record<string, JsonValue>;
  usage?: TokenUsage;
}

export type TranslateChunkFunction = (req: TranslateChunkRequest) => Promise<TranslateChunkResult>;

export type TranslationJSON = {
  [key: string]: string | number | boolean | null | TranslationJSON | TranslationJSON[];
};

export interface BuildDefaultSystemPromptRequest {
  from: string;
  to: string;
  texts: Record<string, JsonValue>;
  context?: string;
  useTextsInPrompt: boolean;
}
