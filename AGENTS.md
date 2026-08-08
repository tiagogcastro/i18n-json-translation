# AGENTS.md

## Build

```bash
npm run build          # tsc && tsc-alias — both required
```

`tsc-alias` resolves `@/*` → `src/*` in emitted JS. Skipping it produces broken imports at runtime.

No `test`, `lint`, or `typecheck` scripts exist. Use `npx tsc --noEmit` for type-checking.

## Module system

CommonJS (`"type": "commonjs"` in package.json). Target ES2022. All imports use `@/` path aliases.

## Architecture

```
src/
  index.ts              # barrel export — all public API flows through here
  types/index.ts        # all interfaces/types defined here first
  core/                 # runTranslation.ts (entry), processTranslation.ts, buildDefaultSystemPrompt.ts
  services/             # openai client/service, report.service.ts, file.service.ts
  utils/                # json.utils.ts (flatten/unflatten), filesystem.utils.ts
```

## Key conventions

- `src/config/dotenv.ts` calls `dotenv.config()` on import — env vars load automatically, never import it manually.
- `processTranslation` parameter signature uses `ProcessTranslationRequest & { translateChunk?: ... }` — the `translateChunk` function is merged in via intersection, not declared in the interface. Don't add it to the interface type.
- All errors are isolated per-file. One failure never aborts the whole run.

## Internal flat-key contract

Keys use dot-notation with `[n]` for arrays: `"FAQ.ITEMS[0].QUESTION"`. Custom `translateChunk` functions receive and must return this flat format — nested objects are dropped defensively.

## Sync behavior (critical)

Only key **presence** is synced:
- Keys in base but not in target → sent to AI for translation
- Keys in target but not in base → deleted from target
- **Changed values in base are NOT propagated.** To force re-translation, delete the key from target files first.

## Dependencies

Runtime: `dotenv`, `fs-extra`, `openai` (v4.x). No other deps.
Publishing: `"files": ["dist"]` — only `dist/` ships to npm.
