import { TranslateOptions } from "@/types";
import fs from "fs-extra";
import path from "path";

const DEFAULT_CONFIG_NAME = "i18ntranslate.json";

export const readConfig = async (
  configPath?: string,
): Promise<Partial<TranslateOptions> & { translateChunk?: any }> => {
  const resolvedPath = configPath ?? path.resolve(process.cwd(), DEFAULT_CONFIG_NAME);

  if (!(await fs.pathExists(resolvedPath))) {
    return {};
  }

  try {
    const config = await fs.readJson(resolvedPath);
    return config ?? {};
  } catch (error: any) {
    console.warn(
      `[ai-i18n-translate] Could not read config at ${resolvedPath}: ${error.message}`,
    );
    return {};
  }
};
