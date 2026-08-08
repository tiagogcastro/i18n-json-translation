import { TranslationSummary } from '@/types';
import fs from "fs-extra";
import path from "path";

export const generateSummaryMarkdown = (summary: TranslationSummary) => {
  const fileNames = Object.keys(summary.details);

  const changedFiles: string[] = [];
  const erroredFiles: string[] = [];
  const syncedFiles: string[] = [];

  for (const fileName of fileNames) {
    const entries = summary.details[fileName];
    const hasError = entries.some((e) => e.error);
    const hasChange = entries.some((e) => e.modified);

    if (hasError) {
      erroredFiles.push(fileName);
    } else if (hasChange) {
      changedFiles.push(fileName);
    } else {
      syncedFiles.push(fileName);
    }
  }

  let detailsSection = "";

  if (changedFiles.length > 0) {
    detailsSection += `\n## 🔄 Changed Files\n\n`;
    for (const fileName of changedFiles) {
      const entries = summary.details[fileName];
      const baseTotal = entries.length > 0 ? entries[0].baseTotal : 0;
      detailsSection += `### ${fileName} (${baseTotal} keys)\n\n`;
      for (const entry of entries) {
        const fallbacks = entry.keysFallback > 0 ? ` (${entry.keysFallback} fallback)` : "";
        detailsSection += `- **${entry.locale}:** +${entry.keysAdded} / ${entry.keysRemoved ? `-${entry.keysRemoved}` : "0"}${fallbacks}\n`;
      }
      detailsSection += "\n";
    }
  }

  if (erroredFiles.length > 0) {
    detailsSection += `\n## ❌ Errors\n\n`;
    for (const fileName of erroredFiles) {
      const entries = summary.details[fileName];
      detailsSection += `### ${fileName}\n\n`;
      for (const entry of entries) {
        if (entry.error) {
          detailsSection += `- **${entry.locale}:** ${entry.error}\n`;
        }
      }
      detailsSection += "\n";
    }
  }

  const hasChanges = changedFiles.length > 0 || erroredFiles.length > 0;

  return `# Translation Report

**Last updated:** ${summary.startedAt.toLocaleString()}

## Configuration

- **Base language:** ${summary.baseLocale}
- **Locales path:** \`${summary.basePath}\`
- **AI model used:** \`${summary.model}\`
- **Chunk size:** ${summary.chunkSize}

## Statistics

- **Base files:** ${summary.totalBaseFiles}
- **Target locales:** ${summary.totalLocales}
- **Files processed:** ${summary.totalFilesProcessed}
| ${summary.totalModifiedFiles} changed | ${summary.totalSyncedFiles} synced | ${summary.totalErrors} errors |
- **AI requests:** ${summary.totalAIRequests}
- **Tokens:** ${summary.totalTokens.toLocaleString()} (${summary.totalPromptTokens.toLocaleString()} prompt + ${summary.totalCompletionTokens.toLocaleString()} completion${summary.totalCachedPromptTokens > 0 ? `, ${summary.totalCachedPromptTokens.toLocaleString()} cached` : ""})
- **Keys:** +${summary.totalKeysAdded} added / ${summary.totalKeysRemoved ? `-${summary.totalKeysRemoved} removed` : "0 removed"}${summary.totalKeysFallback > 0 ? ` / ${summary.totalKeysFallback} fallback` : ""}
- **Execution time:** ${summary.executionTime}
${hasChanges ? detailsSection : ""}
${syncedFiles.length > 0 ? `\n> ℹ️ ${syncedFiles.length} file${syncedFiles.length > 1 ? "s" : ""} already synced and skipped in this report.\n` : ""}
`;
};

export const saveSummary = async (
  markdown: string,
  outputPath: string
) => {
  await fs.ensureDir(path.dirname(outputPath));
  await fs.writeFile(outputPath, markdown);
};
