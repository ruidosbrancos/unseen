# indietok

> Lending a hand to a small indie company currently strapped for resources.

Chrome and Firefox extension to watch TikTok stories anonymously and fix the desktop Web bugs they refuse to fix themselves.

## What it does

### Anonymous story viewing

Blocks TikTok's story view receipts (`story/view`, `story/sec/`), play/stats endpoints (`aweme/stats`, `item/stats`, `interaction/`), and analytics telemetry hosts directly in the page (`fetch`, `XMLHttpRequest`, and `sendBeacon`) with a harmless local `200 OK` response so nothing retries or errors out. Includes its own toggle in the popup.

### Desktop Web fixes

Ever had to hit F5 because TikTok decided it's a sin to watch a video from the Reposts tab and return to it without the whole tab disappearing? Yeah.

TikTok hides `[data-e2e="repost-tab"]` with `display: none` for no reason, and closing a video (`X`) also kicks you back to the Videos tab. The extension keeps the tab visible and puts you back on it as soon as the video closes, so you don't have to hit F5 every time you leave a reposted video.

Ever deleted what you typed in TikTok DMs only to find out after hitting send that it was secretly stored somewhere and got sent along anyway? Yeah, if you regretted typing something and ended up sending it by accident, sorry.

The DM box uses a Draft.js `contenteditable`, which keeps deleted text in React state even when the box looks empty. You clear a message, type something else, hit send, and it sends the old garbage mixed in unless you reload the page. indietok hides the broken input and puts a plain `<textarea>` on top of it, synced one-way to Draft.js, so Backspace actually deletes what you typed.

Opening videos from DMs can also play two unmuted `<video>` elements at once (echoed audio). indietok keeps only the main visible player unmuted and pauses duplicates.

## Install

In Chrome, Edge, or Brave, open `chrome://extensions/`, turn on Developer mode, click Load unpacked, and select this folder.

In Firefox (128+), open `about:debugging#/runtime/this-firefox`, click Load Temporary Add-on, and select `manifest.json`.

Technical details are in [TECHNICAL.md](TECHNICAL.md).
