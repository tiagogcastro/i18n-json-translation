import OpenAI from "openai";

let openaiClient: { key: string; baseURL?: string; client: OpenAI } | null = null;

/**
 * Returns a cached OpenAI client for the given API key.
 *
 * - Falls back to `process.env.OPENAI_API_KEY` when no key is passed
 * - `baseURL` can be overridden for OpenAI-compatible providers (DeepSeek, etc.)
 * - Reuses the client while the key/baseURL stays the same; recreates it when the
 *   key changes (calling `runTranslation` twice with different keys in one
 *   process now works correctly)
 */
export function getOpenAIClient(OPENAI_API_KEY?: string, baseURL?: string): OpenAI {
  const apiKey = OPENAI_API_KEY ?? process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw new Error(
      "OPENAI_API_KEY not found. Pass it to runTranslation() or set the OPENAI_API_KEY environment variable.",
    );
  }

  if (openaiClient && openaiClient.key === apiKey && openaiClient.baseURL === baseURL) {
    return openaiClient.client;
  }

  const client = new OpenAI({
    apiKey,
    baseURL,
  });

  openaiClient = { key: apiKey, baseURL, client };

  return client;
}
