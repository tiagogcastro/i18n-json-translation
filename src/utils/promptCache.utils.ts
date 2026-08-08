const promptCache = new Map<string, string>();

export const getCachedPrompt = (
  key: string,
  buildFn: () => string,
): string => {
  const cached = promptCache.get(key);
  if (cached) {
    return cached;
  }

  const prompt = buildFn();
  promptCache.set(key, prompt);

  return prompt;
};

export const clearPromptCache = () => {
  promptCache.clear();
};
