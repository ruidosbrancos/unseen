# indietok: Technical documentation

Manifest V3 browser extension for Chrome (111+) and Firefox (128+), using a `MAIN` world script, an `ISOLATED` content script, and injected CSS.

## Defaults and storage

Settings are stored in `storage.local`:

- `anonymousStories` (default `true`): enables anonymous story viewing.
- `bugFixes` (default `false`): enables the desktop Web bug fixes.

## Architecture

`manifest.json` registers two content scripts at `document_start`: `src/injected.js` in `world: "MAIN"` and `src/content.js` with `src/styles.css` in the `ISOLATED` world.

`src/injected.js` intercepts `fetch`, `XMLHttpRequest` (`open`/`send`), and `navigator.sendBeacon` when `anonymousStories` is enabled. It blocks story view POST endpoints (`/tiktok/v1/story/view`, `/tiktok/story/view`, `/api/story/view`, `/api/*/story/view`, `/api/*/story/sec/`), play/stats POST endpoints (`/aweme/v1/aweme/stats`, `/api/item/stats`, `/api/*/interaction/`), and telemetry hosts (`analytics.tiktok.com`, `mcs-va.tiktokv.com`, `mcs-sg.tiktokv.com`, `mon-va.tiktokv.com`, `mon.tiktokv.com`, `log-va.tiktokv.com`), returning a local `200 OK` JSON response (`{"status_code":0,"statusCode":0,"status_msg":""}`).

When `bugFixes` is enabled, `src/styles.css` and `src/content.js` keep `[data-e2e="repost-tab"]` visible and restore it after closing a `/video/` or `/photo/` modal (`[data-e2e="browse-close"]` or `Escape`). In `src/injected.js`, the DM composer mounts `<textarea class="tiktok-fixer-dm-textarea">` inside `[data-e2e="dm-new-input-editor"]`, hides original children while keeping them mounted for React, syncs `textarea.value` one-way into Draft.js `EditorState` via React Fiber, and mirrors external Draft.js updates (such as emojis picked from TikTok's emoji panel) back into the textarea using `lastSyncedText`. After sending, `textarea.value` clears immediately and `DraftEditor` DOM mutations are ignored for `800ms`. `src/injected.js` also listens to `play` and `volumechange` to pause duplicate unmuted `<video>`/`<audio>` elements, keeping only the largest visible player.
