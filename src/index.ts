import "./config/dotenv";

export { runTranslation } from './core/runTranslation';
export { processTranslation } from './core/processTranslation';
export { openAITranslateChunk, stripJsonFences } from './services/openai/openai.service';
export { buildDefaultSystemPrompt } from './core/buildDefaultSystemPrompt';
export { validateTranslation } from './core/validateTranslation';
export { flattenJSON, unflattenJSON, EMPTY_OBJECT, EMPTY_ARRAY } from './utils/json.utils';
export { getCachedPrompt, clearPromptCache } from './utils/promptCache.utils';
export { loadTranslationCache, saveTranslationCache, lookupCache, addToCache, clearTranslationCache } from './services/cache.service';
export { readConfig } from './services/config.service';
export { createAnthropicTranslateChunk } from './providers/anthropic';
export { createGeminiTranslateChunk } from './providers/gemini';
export { createDeepSeekTranslateChunk } from './providers/deepseek';
export { getAllJsonFilesFromLocale } from './utils/filesystem.utils';
export { generateSummaryMarkdown, saveSummary } from './services/report.service';
export { ensureLocaleFile, readJSON, writeJSON } from './services/file.service';
export { getOpenAIClient } from './services/openai/openai.client';

export type {
  BuildDefaultSystemPromptRequest,
  EnsureLocaleFile,
  FlatJSON,
  GetAllJsonFilesFromLocaleRequest,
  JsonValue,
  ProcessTranslationRequest,
  ProcessTranslationResult,
  ReportOptions,
  TokenUsage,
  TranslateChunkFunction,
  TranslateChunkRequest,
  TranslateChunkResult,
  TranslateOptions,
  TranslationJSON,
  TranslationProgress,
  TranslationSummary,
  UnflattenJSONRequest,
} from './types';
