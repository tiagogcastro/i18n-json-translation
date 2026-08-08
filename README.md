# AI-i18n-Translate

Automate the translation of your i18n JSON files using AI. Framework-agnostic — works with React, Vue, Svelte, vanilla JS, or any stack that uses JSON locale files.

Integrates with OpenAI (default), Anthropic, Gemini, DeepSeek, or any custom AI provider.

---

## Features

- **Automatic translation** of i18n JSON files — nested objects and arrays supported
- **Multiple languages** and regional variants (`en-GB`, `es-MX`, `pt-BR`)
- **Preserves placeholders** (`{{count}}`, `{username}`, `%s`) and JSON structure
- **Token tracking** — prompt/completion/cached token counts in every report
- **Translation cache** — reuses previous translations, saves API calls and tokens
- **Prompt cache** — system instructions built once per locale pair
- **Parallel processing** — configure concurrency per locale or per file for speed
- **Zero-fallback guarantee** — retries incomplete chunks, auto-corrects previous fallbacks
- **Retry with exponential backoff** — handles rate-limit and transient failures
- **Dry-run mode** — preview changes without writing files
- **Git-diff mode** — only translate files changed since last commit (great for CI)
- **Validation** — checks for broken placeholders and unbalanced braces
- **Markdown report** — full summary with token counts, changes, and errors
- **CLI interface** — `npx ai-i18n-translate --from en --to pt,es,fr`
- **Config file** — `.i18ntranslate.json` for project defaults
- **Built-in provider presets** for Anthropic, Gemini, and DeepSeek
- **Pluggable** — bring your own AI provider via `translateChunk`

---

## Installation

```bash
npm install @tiagogcastro/ai-i18n-translate
# or
yarn add @tiagogcastro/ai-i18n-translate
```

Requires Node.js 18+.

---

## Quick Start

### CLI (one-liner)

```bash
npx ai-i18n-translate --from en --to pt,es,fr --base-path ./locales --model gpt-4o-mini --report
```

Or with a config file:

```json
// .i18ntranslate.json
{
  "baseLocale": "en",
  "basePath": "./locales",
  "model": "gpt-4o-mini",
  "parallelLocales": 4
}
```

```bash
npx ai-i18n-translate --to pt,es,fr
```

### Programmatic

```ts
import { runTranslation } from '@tiagogcastro/ai-i18n-translate';

await runTranslation({
  baseLocale: 'en',
  targetLocales: ['pt', 'fr', 'es-MX'],
  model: 'gpt-4o-mini',
  basePath: './locales',
  chunkSize: 10,
  parallelLocales: 4,
  reportOptions: { enabled: true, outputPath: './translation-summary.md' },
});
```

---

## All Options

| Option | Type | Default | Description |
|---|---|---|---|
| `baseLocale` | `string` | required | Source language |
| `targetLocales` | `string[]` | required | Languages to translate to |
| `model` | `string` | required | AI model name |
| `basePath` | `string` | required | Path to locale files |
| `chunkSize` | `number` | `10` | Keys per AI request |
| `parallelLocales` | `number` | `1` | Concurrent locales per base file |
| `parallelFiles` | `number` | `1` | Concurrent base files |
| `dryRun` | `boolean` | `false` | Preview without writing |
| `cache` | `boolean` | `true` | Enable translation cache |
| `maxRetries` | `number` | `0` | Retries on API failure |
| `retryBaseDelayMs` | `number` | `1000` | Base delay for exponential backoff |
| `gitDiff` | `boolean` | `false` | Only translate files changed in git |
| `validate` | `boolean` | `false` | Check for broken placeholders |
| `context` | `string` | — | Terminology/instructions for the AI |
| `onProgress` | `(progress: TranslationProgress) => void` | — | Progress callback |
| `translateChunk` | `TranslateChunkFunction` | built-in | Custom AI provider |
| `reportOptions` | `{ enabled, outputPath }` | — | Markdown summary report |
| `OPENAI_API_KEY` | `string` | env var | Falls back to `process.env.OPENAI_API_KEY` |

---

## Translation Cache

Enabled by default. Saves a `.i18ntranslate-cache.json` file in your `basePath`. The same source text across any file or re-run is reused without calling the AI — huge savings for repeated phrases.

```ts
await runTranslation({ cache: false }); // disable
```

---

## Parallel Processing

Speed up runs with many locales:

```ts
await runTranslation({
  targetLocales: ['pt', 'es', 'fr', 'de', 'ar', 'zh', 'ja', 'ko'],
  parallelLocales: 4,   // 4 locales at a time per file
  parallelFiles: 2,      // 2 base files at a time (use with caution)
});
```

---

## Dry-run

Preview what would change without writing any files:

```ts
await runTranslation({ dryRun: true });
```

---

## Retry

Handles rate limits and transient failures automatically:

```ts
await runTranslation({
  maxRetries: 3,
  retryBaseDelayMs: 1000,  // 1s → 2s → 4s
});
```

---

## Git-diff Mode

Only translate files that changed since the last commit. Perfect for CI:

```ts
await runTranslation({ gitDiff: true });
```

---

## Validation

Checks for broken placeholders and unbalanced braces after translation:

```ts
await runTranslation({ validate: true });
```

---

## Using Another AI Provider

### Pre-built presets

```ts
import { runTranslation, createAnthropicTranslateChunk } from '@tiagogcastro/ai-i18n-translate';
import Anthropic from '@anthropic-ai/sdk';

await runTranslation({
  baseLocale: 'en',
  targetLocales: ['fr'],
  basePath: './locales',
  model: 'claude-3-5-sonnet-latest',
  translateChunk: createAnthropicTranslateChunk(new Anthropic({ apiKey: '...' })),
});
```

Available presets: `createAnthropicTranslateChunk`, `createGeminiTranslateChunk`, `createDeepSeekTranslateChunk`.

### Custom provider

Implement a `TranslateChunkFunction` that returns `{ translations, usage? }`:

```ts
import { TranslateChunkFunction, runTranslation } from '@tiagogcastro/ai-i18n-translate';

const myProvider: TranslateChunkFunction = async ({ texts, systemPrompt }) => {
  // Call your AI here
  return {
    translations: { /* flat-key → translated value */ },
    usage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 },
  };
};

await runTranslation({ translateChunk: myProvider, /* ... */ });
```

> **Flat key contract:** `texts` uses dot-notation with `[n]` for arrays (e.g. `"FAQ.ITEMS[0].QUESTION"`). Return the same flat format — nested objects are dropped defensively.

---

## Report Example

```
# Translation Report

**Last updated:** 2026-08-08 14:30:00

## Configuration

- **Base language:** en
- **Locales path:** `./locales`
- **AI model used:** `gpt-4o-mini`
- **Chunk size:** 10

## General Statistics

- **Base files processed:** 45
- **Locales processed:** 12
- **Total files processed:** 540
- **AI usage (requests):** 1,230
- **AI usage (tokens):** 856,420 (612,300 prompt + 244,120 completion, 45,000 cached)
- **Modified files:** 512
- **Files already synced before:** 28
- **Files with errors:** 0
- **Total keys added:** 4,520
- **Total keys removed:** 120
- **Total keys filled with base fallback:** 3
- **Total execution time:** 12.45s
```

---

## Recommended Configurations

### chunkSize by project size

| Project size | chunkSize | Why |
|---|---|---|
| Small (1-3 locales, <500 keys) | **10** | Small chunks fit comfortably; every key gets full attention |
| Medium (3-8 locales, <2000 keys) | **15** | Good balance of speed vs completeness |
| Large (8+ locales, >2000 keys, long context) | **20** | Cuts total API calls by 50% vs 10, saves tokens without losing keys |
| Enterprise (15+ locales, context >2000 tokens) | **20** | The context dominates token cost — fewer calls = less repeated context |

Never go above 25. The AI starts omitting keys past ~25-30 items in a single prompt.

### Building a good context

The library's built-in prompt already covers:
- Preserving keys, placeholders, HTML tags
- Not translating product names or brands
- Returning JSON only

Your `context` should ADD only what the library **can't know** about your app:

```ts
context: `
Product: MyApp is a task manager with real-time collaboration.

Never translate: "MyApp", "Kanban", "Gantt"

Locale-specific:
- "pt" → Brazilian Portuguese, formal
- "ja" → Japanese, polite register
- "ar" → Arabic, RTL-aware

SEO: META.TITLE values must include "{keyword} | MyApp" format.
`
```

The key rule: **every line in context costs tokens in every chunk**. Remove anything the library already handles (keys, placeholders, JSON format).

### How fallback works

Fallback is the **last resort**. The library never accepts an incomplete translation without a fight:

1. AI is asked to translate a chunk of keys
2. If some keys are missing from the response → **retry** (up to `maxRetries`, with exponential backoff)
3. If still missing after retries → keys are filled with the base-locale value and **marked as fallback** in the report
4. On the next run, those fallback keys are detected (`target === source`) and **automatically retranslated**

In practice, you should see zero fallbacks on most runs. If you see them consistently, it's a sign the AI model is overloaded — try reducing `chunkSize` or switching models.

### Development (first-time translation)

```ts
await runTranslation({
  baseLocale: 'en',
  targetLocales: ['pt', 'es', 'fr'],
  model: 'gpt-4o-mini',
  basePath: './locales',
  chunkSize: 10,
  parallelLocales: 3,
  cache: true,
  maxRetries: 2,
  validate: true,
  reportOptions: { enabled: true, outputPath: './translation-summary.md' },
});
```

**Why:** `parallelLocales: 3` balances speed vs rate-limit risk. Cache on for re-runs. Validation catches broken placeholders. `maxRetries: 2` handles occasional rate limits.

### CI / Automated pipeline

```ts
await runTranslation({
  baseLocale: 'en',
  targetLocales: ['pt', 'es', 'fr', 'de', 'ja'],
  model: 'gpt-4o-mini',
  basePath: './locales',
  chunkSize: 10,
  parallelLocales: 4,
  gitDiff: true,
  cache: true,
  maxRetries: 3,
  validate: true,
  reportOptions: { enabled: true, outputPath: './translation-report.md' },
});
```

**Why:** `gitDiff: true` only translates changed files — essential for CI speed. `parallelLocales: 4` maximizes throughput. Higher retries for reliability. Commit the `.i18ntranslate-cache.json` to share cache across CI runs.

### Heavy project (10+ locales, many files)

```ts
await runTranslation({
  baseLocale: 'en',
  targetLocales: ['pt', 'es', 'fr', 'de', 'ar', 'zh', 'ja', 'ko'],
  model: 'gpt-4o-mini',
  basePath: './locales',
  chunkSize: 10,
  parallelLocales: 4,
  cache: true,
  maxRetries: 2,
  reportOptions: { enabled: true, outputPath: './translation-summary.md' },
});
```

**Why:** `parallelLocales: 4` gives ~4x speedup without hitting rate limits on `gpt-4o-mini`. Keep `parallelFiles: 1` unless you have plenty of RAM. Use `glossary` for consistent term translation across locales.

### Tips

- **`gpt-4o-mini` over `gpt-4o`:** 40x cheaper for key-preservation translation tasks — same quality.
- **`dryRun: true` first** to preview the report and estimate tokens before spending credits.
- **Commit `.i18ntranslate-cache.json`** to share translation cache across dev team and CI.
- **Commit `.i18ntranslate.json`** to standardize project config.

## How Syncing Works

The library syncs **by key presence**:

- **Added** — key exists in base but not in target → sent to AI
- **Removed** — key exists in target but not in base → deleted from target
- **Changed values** — NOT propagated. Delete the key from target files to force re-translation.

Array items compared by index: `FAQ.ITEMS[0].QUESTION` vs `FAQ.ITEMS[1].QUESTION`.

---

## Error Handling

- Malformed AI responses are sanitized; unparseable chunks fail gracefully, rest continues
- Missing keys in AI responses are filled with base-locale values and counted as `fallback`
- Invalid target JSON files are treated as empty (warning printed)
- Per-file errors are isolated — one bad file never aborts the run

---

## Folder Structure

Any layout works — the library auto-discovers all `.json` files:

```
locales/{locale}/home/page.json       -> locales/en/home/page.json
locales/{locale}/home-page.json       -> locales/en/home-page.json
locales/{locale}.json                 -> locales/en.json
```

> The `baseLocale` defines what gets translated. Files not present in `baseLocale` are skipped.

### Key naming best practices

The library flattens nested JSON into dot-separated paths (`META.TITLE`, `FAQ.ITEMS[0].QUESTION`). Following these conventions prevents edge cases and helps the AI produce consistent results:

**1. Avoid dots (`.`) in key names**

Keys with literal dots (`"FC.26"`, `"U.S.A"`) are technically escaped by the library (`FC%2E26`), but they make the flat-key output harder to read for both humans and the AI:

```json
// Avoid
{ "FC.26": { "TITLE": "Buy coins" } }  // becomes "FC%2E26.TITLE" in flat keys

// Prefer
{ "FC_26": { "TITLE": "Buy coins" } }  // becomes "FC_26.TITLE" — clear
```

**2. Pick a consistent casing convention**

Stick to one style across all files. The AI performs better when keys follow a predictable pattern:

```json
// Prefer
{ "META_TITLE": "Home", "HERO_H1": "Welcome" }           // SCREAMING_SNAKE_CASE

// Not
{ "metaTitle": "Home", "hero_h1": "Welcome" }             // mixed casing
```

**3. Separate into namespaces (multiple files)**

Split large translation files into logical namespaces by section or page. Smaller files mean fewer keys per AI request, better context alignment, and faster incremental runs:

```
locales/en/pages/home.json       // 30 keys — home page
locales/en/pages/checkout.json   // 25 keys — checkout
locales/en/shared/common.json    // 15 keys — reused strings
locales/en/shared/errors.json    // 10 keys — error messages
```

vs one monolithic file with 80 keys mixing unrelated sections. The AI translates better when all keys in a chunk share the same context.

**4. Keep values short and focused**

AI translation quality degrades with very long strings. Break paragraphs into smaller key-value pairs when possible. The `chunkSize` default of 10 is tuned for UI-scale text — adjust up for single-word labels, down for long-form content.

---

## Technologies

Node.js · TypeScript · OpenAI · Anthropic · Gemini · DeepSeek

---

## Author

Developed by [Tiago Gonçalves de Castro](https://github.com/tiagogcastro)
