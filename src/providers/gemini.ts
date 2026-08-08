import { TranslateChunkRequest, TranslateChunkResult } from "@/types";

type GeminiClient = {
  generateContent: (params: {
    model: string;
    contents: Array<{ role: "user"; parts: Array<{ text: string }> }>;
    systemInstruction?: { parts: Array<{ text: string }> };
    generationConfig?: { temperature?: number };
  }) => Promise<{
    response: {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
      usageMetadata?: {
        promptTokenCount: number;
        candidatesTokenCount: number;
        totalTokenCount: number;
      };
    };
  }>;
};

export const createGeminiTranslateChunk =
  (client: GeminiClient) =>
  async ({
    model,
    texts,
    systemPrompt = "",
  }: TranslateChunkRequest): Promise<TranslateChunkResult> => {
    const response = await client.generateContent({
      model,
      systemInstruction: {
        parts: [{ text: systemPrompt + "\n\nReturn ONLY a valid JSON object. No markdown, no explanation." }],
      },
      contents: [
        { role: "user", parts: [{ text: JSON.stringify(texts) }] },
      ],
      generationConfig: { temperature: 0 },
    });

    const content = response.response?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    const start = content.indexOf("{");
    const end = content.lastIndexOf("}");
    const json = start !== -1 && end !== -1 && end > start
      ? content.slice(start, end + 1)
      : content;

    const metadata = response.response?.usageMetadata;

    try {
      return {
        translations: JSON.parse(json),
        usage: metadata
          ? {
              promptTokens: metadata.promptTokenCount,
              completionTokens: metadata.candidatesTokenCount,
              totalTokens: metadata.totalTokenCount,
            }
          : undefined,
      };
    } catch {
      throw new Error(
        "[Gemini] AI returned malformed JSON that could not be parsed.",
      );
    }
  };
