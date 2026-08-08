import { TranslateChunkRequest, TranslateChunkResult } from "@/types";

type AnthropicClient = {
  messages: {
    create: (params: {
      model: string;
      max_tokens: number;
      temperature: number;
      system: string;
      messages: Array<{ role: "user"; content: string }>;
    }) => Promise<{
      content: Array<{ type: "text"; text: string }>;
      usage?: { input_tokens: number; output_tokens: number };
    }>;
  };
};

export const createAnthropicTranslateChunk =
  (client: AnthropicClient) =>
  async ({
    model,
    texts,
    systemPrompt = "",
  }: TranslateChunkRequest): Promise<TranslateChunkResult> => {
    const response = await client.messages.create({
      model,
      max_tokens: 4096,
      temperature: 0,
      system: systemPrompt + "\n\nReturn ONLY a valid JSON object. No markdown, no explanation.",
      messages: [
        { role: "user", content: JSON.stringify(texts) },
      ],
    });

    const content = response.content[0]?.text ?? "{}";
    const start = content.indexOf("{");
    const end = content.lastIndexOf("}");
    const json = start !== -1 && end !== -1 && end > start
      ? content.slice(start, end + 1)
      : content;

    try {
      return {
        translations: JSON.parse(json),
        usage: response.usage
          ? {
              promptTokens: response.usage.input_tokens,
              completionTokens: response.usage.output_tokens,
              totalTokens: response.usage.input_tokens + response.usage.output_tokens,
            }
          : undefined,
      };
    } catch {
      throw new Error(
        "[Anthropic] AI returned malformed JSON that could not be parsed.",
      );
    }
  };
