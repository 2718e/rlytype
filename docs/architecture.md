# RlyType architecture

Practice runs in the browser. The optional backup server is outside the typing loop.

## From dictionary to exercise

The Vite app in `apps/frontend` loads the language list from `public/languages.json`. It looks up the selected dictionary in IndexedDB before fetching it from `public/languages/`. It passes the words to `TypingEngine.init` in `packages/engine`.

`packages/generator` indexes words by the patterns extracted in `packages/core`. The engine chooses targets using the [exercise priority rules](exercise-priority.md). The generator then picks words for those targets. The active batch and its preview travel together in the engine state defined in `packages/types`.

## Typing and rendering

The hidden input in `apps/frontend/src/input` handles text composition, spaces and backspace. The engine tracks first attempts separately from the editable text so corrections cannot overwrite practice evidence. It updates pattern statistics in memory and saves changed records through `packages/storage`.

`apps/frontend/src/main.ts` subscribes to engine changes. `BatchRenderer` in `packages/ui` updates the active words and keeps the dimmed preview until its words change. The last correct character promotes the preview immediately. A separate task recalculates the automatic target and mastery and prepares another preview. This keeps the displayed words stable while the learner types. Switching dictionary, stage, strategy or pattern count replaces both batches.

## Persistence

IndexedDB stores pattern history, settings and cached dictionaries. The optional [SQLite backup](sqlite-backup.md) stores snapshots of settings and pattern history. The frontend backup client lives in `apps/frontend/src/backup.ts` and the server in `server/backup.mjs`.
