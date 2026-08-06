import "./config/dotenv";

export { runTranslation } from './core/runTranslation';
export { processTranslation } from './core/processTranslation';
export { openAITranslateChunk, stripJsonFences } from './services/openai/openai.service';
export { buildDefaultSystemPrompt } from './core/buildDefaultSystemPrompt';
export { flattenJSON, unflattenJSON, EMPTY_OBJECT, EMPTY_ARRAY } from './utils/json.utils';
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
  TranslateChunkFunction,
  TranslateChunkRequest,
  TranslateOptions,
  TranslationJSON,
  TranslationSummary,
  UnflattenJSONRequest,
} from './types';
