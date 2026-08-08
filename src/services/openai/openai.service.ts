import { getOpenAIClient } from '@/services/openai/openai.client';
import { TokenUsage, TranslateChunkRequest, TranslateChunkResult } from '@/types';

/**
 * Strips markdown code fences and extracts the outermost JSON object.
 * DeepSeek/OpenAI occasionally wrap the response in ```json fences or
 * append trailing text after the closing brace.
 */
export function stripJsonFences(raw: string): string {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    return cleaned;
  }

  return cleaned.slice(start, end + 1);
}

/**
 * Default OpenAI-backed chunk translator.
 *
 * Guards against:
 * - empty `choices` arrays
 * - malformed / fenced / truncated AI output
 * - leaking chunk content to stdout
 */
export const openAITranslateChunk = async ({
  model,
  texts,
  OPENAI_API_KEY,
  systemPrompt = "",
}: TranslateChunkRequest): Promise<TranslateChunkResult> => {
  const client = getOpenAIClient(OPENAI_API_KEY);

  const response = await client.chat.completions.create({
    model,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: JSON.stringify(texts) },
      { role: "user", content: "Return a valid JSON object only, with all keys unchanged." },
    ],
  });

  const content = response.choices[0]?.message?.content ?? "{}";
  const cleaned = stripJsonFences(content);

  const usage: TokenUsage | undefined = response.usage
    ? {
        promptTokens: response.usage.prompt_tokens,
        completionTokens: response.usage.completion_tokens,
        totalTokens: response.usage.total_tokens,
        cachedPromptTokens: response.usage.prompt_tokens_details?.cached_tokens,
      }
    : undefined;

  try {
    return { translations: JSON.parse(cleaned), usage };
  } catch {
    throw new Error(
      "AI returned malformed JSON that could not be parsed. No files were modified for this chunk.",
    );
  }
};
