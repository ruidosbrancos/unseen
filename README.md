# indietok

> Lending a hand to a small indie company currently strapped for resources.

Chrome and Firefox extension for watching TikTok stories anonymously, with optional fixes for desktop Web bugs.

## Main feature

### Anonymous story viewing (on by default)

Blocks TikTok's story view receipts (`story/view`, `story/sec/`), play/stats endpoints (`aweme/stats`, `item/stats`, `interaction/`), and analytics telemetry hosts directly in the page (`fetch`, `XMLHttpRequest`, and `sendBeacon`), returning a local `200 OK` response so playback continues without errors or retries.

## Optional bug fixes (off by default)

Enable **Bug fixes** in the popup to turn these on (saved locally):

- Keeps the Reposts tab (`[data-e2e="repost-tab"]`) visible and restores it after closing a video.
- Replaces the Draft.js DM input with a native `<textarea>` so deleted text is not retained or sent.
- Pauses duplicate unmuted `<video>`/`<audio>` elements when opening DM videos.

## Install

In Chrome, Edge, or Brave, open `chrome://extensions/`, turn on Developer mode, click Load unpacked, and select this folder.

In Firefox (128+), open `about:debugging#/runtime/this-firefox`, click Load Temporary Add-on, and select `manifest.json`.

Technical details are in [TECHNICAL.md](TECHNICAL.md).
