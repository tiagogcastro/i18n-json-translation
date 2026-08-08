#!/usr/bin/env node
import "../config/dotenv";

import { runTranslation } from "@/core/runTranslation";
import { readConfig } from "@/services/config.service";

type ParsedArgs = Record<string, string | boolean>;

const parseArgs = (): ParsedArgs => {
  const args: ParsedArgs = {};
  const argv = process.argv.slice(2);

  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const key = argv[i].slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }

  return args;
};

const toBool = (val: any): boolean | undefined => {
  if (val === undefined || val === null) return undefined;
  if (typeof val === "boolean") return val;
  if (val === "true" || val === "1") return true;
  if (val === "false" || val === "0") return false;
  return undefined;
};

const toNumber = (val: any): number | undefined => {
  if (val === undefined || val === null) return undefined;
  const n = Number(val);
  return isNaN(n) ? undefined : n;
};

const toStringArray = (val: any): string[] | undefined => {
  if (!val) return undefined;
  if (typeof val === "string") return val.split(",").map((s) => s.trim()).filter(Boolean);
  return undefined;
};

const main = async () => {
  const args = parseArgs();

  if (args["help"] || args["h"]) {
    console.log(`
Usage: ai-i18n-translate [options]

Options:
  --from <locale>         Base locale (default: reads from config)
  --to <locale,...>        Target locales, comma-separated
  --model <model>          AI model (e.g. gpt-4o-mini)
  --base-path <path>       Path to locale files
  --chunk-size <n>         Keys per request (default: 10)
  --parallel-locales <n>   Concurrent locales per file (default: 1)
  --parallel-files <n>     Concurrent files (default: 1)
  --dry-run                Preview changes without writing files
  --no-cache               Disable translation cache
  --max-retries <n>        Retries on failure (default: 0)
  --retry-delay <ms>       Base delay for retries (default: 1000)
  --context <text>         Terminology/guidance for the AI
  --report                 Enable report generation
  --report-path <path>     Report output path (default: ./translation-summary.md)
  --help, -h               Show this help
`);
    process.exit(0);
  }

  const config = await readConfig(args["config"] as string | undefined);

  const baseLocale = (args["from"] as string) ?? config.baseLocale;
  const targetLocales = toStringArray(args["to"]) ?? config.targetLocales;

  if (!baseLocale || !targetLocales || targetLocales.length === 0) {
    console.error("Error: --from and --to are required (or set in config file).");
    process.exit(1);
  }

  const reportEnabled = args["report"] ? true : config.reportOptions?.enabled ?? false;
  const reportPath = (args["report-path"] as string) ?? config.reportOptions?.outputPath ?? "translation-summary.md";

  await runTranslation({
    baseLocale,
    targetLocales,
    model: (args["model"] as string) ?? config.model ?? "gpt-4o-mini",
    basePath: (args["base-path"] as string) ?? config.basePath ?? "./locales",
    chunkSize: toNumber(args["chunk-size"]) ?? config.chunkSize ?? 10,
    parallelLocales: toNumber(args["parallel-locales"]) ?? config.parallelLocales ?? 1,
    parallelFiles: toNumber(args["parallel-files"]) ?? config.parallelFiles ?? 1,
    dryRun: toBool(args["dry-run"]) ?? config.dryRun ?? false,
    cache: args["no-cache"] ? false : config.cache ?? true,
    maxRetries: toNumber(args["max-retries"]) ?? config.maxRetries ?? 0,
    retryBaseDelayMs: toNumber(args["retry-delay"]) ?? config.retryBaseDelayMs ?? 1000,
    context: (args["context"] as string) ?? config.context,
    reportOptions: reportEnabled
      ? { enabled: true, outputPath: reportPath }
      : undefined,
  });
};

main().catch((error) => {
  console.error(`\n[ai-i18n-translate] Fatal error: ${error.message}`);
  process.exit(1);
});
