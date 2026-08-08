import { getOpenAIClient } from "@/services/openai/openai.client";
import { TokenUsage, TranslateChunkRequest, TranslateChunkResult } from "@/types";

const stripJsonFences = (raw: string): string => {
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
};

export const createDeepSeekTranslateChunk =
  (apiKey: string, baseURL = "https://api.deepseek.com") =>
  async ({
    model = "deepseek-chat",
    texts,
    systemPrompt = "",
  }: TranslateChunkRequest): Promise<TranslateChunkResult> => {
    const client = getOpenAIClient(apiKey, baseURL);

    const response = await client.chat.completions.create({
      model,
      temperature: 0,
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
        }
      : undefined;

    try {
      return { translations: JSON.parse(cleaned), usage };
    } catch {
      throw new Error(
        "[DeepSeek] AI returned malformed JSON that could not be parsed.",
      );
    }
  };
