# Watch Party Sync — Design Spec

## Purpose

Let two people (a couple) watch the same movie/show together on JioHotstar while
physically apart, with playback (play/pause/seek) synced between their two
browsers, plus lightweight emoji reactions and text chat overlaid on the video.

## Constraints & Context

- Both watch on **desktop Chrome**, each with their own JioHotstar login/tab —
  not a shared video file, so we cannot control playback server-side; we must
  hook into each person's own JioHotstar web player.
- The two people are **often on different networks/locations**, so sync must
  work over the public internet, not just LAN.
- Only ever **two participants**. No need for room discovery, user accounts,
  or multi-party scaling.
- **Setup must be ≤4 clicks total** to start a session (see Setup Flow below).
- Backend is **self-hosted** — one partner runs a small relay server locally
  and exposes it via a tunnel, rather than paying for/maintaining cloud
  infrastructure.

## Architecture

```
[Wife's Chrome]                                   [Your Chrome]
  extension  <--WebSocket-->  Cloudflare Tunnel  <--WebSocket-->  extension
                                     |
                              relay server (Node.js, your machine)
```

### Components

1. **Relay server** (Node.js + `ws`) — a dumb message broker. In-memory
   `Map<roomId, Set<WebSocket>>`. Relays any message from one room member to
   the other. No database, no persistence, no auth beyond knowing the room ID
   (the tunnel URL + room ID together act as the shared secret).

2. **Chrome extension** (Manifest V3), installed by both people:
   - **Content script** on `jiohotstar.com` pages: locates the page's `<video>`
     element, listens for `play`/`pause`/`seeked` events, and can call
     `.play()`, `.pause()`, set `.currentTime`. These properties/methods work
     even on DRM (EME/Widevine) protected `<video>` elements — only decoding
     is protected, not the playback control surface.
   - **Overlay UI**: a collapsible side panel injected into the JioHotstar
     page — connection status, emoji reaction buttons, chat input/history.
   - **Background service worker**: owns the WebSocket connection to the relay
     (via the tunnel URL) and relays messages to/from the content script.
   - **Join-page content script**: matches `*://*.trycloudflare.com/*`, runs
     on the tiny auto-join page served by the relay, extracts the room ID,
     and hands it to the background worker to connect — this is what makes
     the guest's "click the link" flow work without opening the extension
     popup.

3. **Tunnel**: `cloudflared tunnel --url <local-port>` — no account needed,
   generates a temporary public HTTPS/WSS `*.trycloudflare.com` URL for the
   duration of the session. Chosen over ngrok because quick tunnels have no
   session time limit and require no signup.

4. **Launcher script** (`Start Watch Party.command`, macOS): double-clickable
   shell script that:
   - Checks for `cloudflared` on `$PATH`; if missing, shows a one-time macOS
     notification with the `brew install cloudflared` command to run, then
     exits (this is a one-time setup cost, not a per-session step).
   - Starts the relay server as a background process.
   - Starts `cloudflared tunnel --url` pointed at the relay's port.
   - Parses the tunnel's public URL from `cloudflared`'s output.
   - Generates a random room ID, builds a join link
     (`https://<tunnel-url>/join?room=<roomId>`), copies it to the clipboard,
     and fires a macOS notification: "Link copied — send it to your wife!"

## Setup Flow (click budget)

**Host (you): 1 click** — double-click `Start Watch Party.command`. Everything
else (server, tunnel, room ID, clipboard copy, notification) happens
automatically. You then paste the link into whatever chat app you already use
to send it to your wife (not a click within the tool itself).

**Guest (wife): 1 click** — she clicks the received link. It opens the relay's
auto-join page in Chrome; the join-page content script detects the room ID,
tells the background worker to connect to that room, and redirects her to
JioHotstar. No popup, no pasting.

**Fallback (2 clicks, only if the link fails)** — e.g. the tunnel domain is
blocked on her network. Open the extension popup (1 click), paste the room
code manually and click "Join" (1 click).

Total: 2 clicks combined for the common path, comfortably under the 4-click
ceiling, with a 2-click manual fallback in reserve.

## Sync Protocol

Symmetric model: either person's play/pause/seek action drives both players.
Messages are JSON over the WebSocket relay:

```
{ type: 'play',     time: 123.4 }
{ type: 'pause',    time: 123.4 }
{ type: 'seek',     time: 123.4 }
{ type: 'reaction', emoji: '❤️' }
{ type: 'chat',     text: '...' }
{ type: 'heartbeat', time: 123.4, paused: false }
```

**Echo suppression**: before broadcasting a local play/pause/seek, the content
script tags that action with a short-lived "suppress echo" flag (a few hundred
ms). When the mirrored action arrives from the relay and is applied locally
(triggering the same native video events), the script recognizes it falls
within the suppression window and does not re-broadcast it — preventing
infinite ping-pong between the two sides.

**Drift correction**: each side sends a `heartbeat` every ~15s with its
current time and paused state. If the receiving side's own time differs by
more than ~2s (buffering, ad breaks, etc.) with no corresponding
explicit pause/seek to explain it, it quietly nudges its own `currentTime` to
match — no user-facing interruption.

**Reconnection**: on WebSocket drop (sleep, tunnel hiccup), the background
worker retries with exponential backoff and the overlay shows a
"Reconnecting…" badge. On reconnect, both sides exchange a fresh `heartbeat`
to resync immediately rather than waiting for the next interval.

**Session end**: if the host's tunnel/process goes down entirely, the guest's
overlay shows "Party ended" and reactions/chat gray out, but her local
JioHotstar playback continues unaffected — she can keep watching solo.

## Reactions & Chat UI

A slim collapsible panel docked to the side of the JioHotstar player (toggled
via a small tab so it doesn't obscure the video):

- Row of ~6 quick-tap emoji buttons (❤️ 😂 😮 👏 😢 🔥). Tapping one
  broadcasts a `reaction` message; both sides show an animated emoji burst
  floating up over the player.
- Single-line chat input below. Sent messages appear as a transient toast
  over the video (fades after a few seconds) and are also kept in a
  scrollable history within the panel when expanded.

## Error Handling Summary

| Failure | Behavior |
|---|---|
| WebSocket drops | Auto-reconnect w/ backoff, "Reconnecting…" badge, resync via heartbeat on reconnect |
| Playback drifts >2s without explicit action | Silent local `currentTime` correction |
| Host's tunnel/process dies | Guest sees "Party ended"; her playback is unaffected |
| `cloudflared` not installed | Launcher shows one-time install instructions, exits without starting a session |
| Join link blocked/fails | Manual "Join with code" fallback in extension popup (2 clicks) |

## Testing Approach

The core dependency — a real, DRM-protected OTT video player — isn't
practical to drive in automated end-to-end tests. Scope:

- **Unit tests** for pure logic: echo-suppression timing, drift-correction
  math, message protocol encode/decode, room-ID generation.
- **Manual testing** between two real Chrome profiles (simulating the two
  participants) for the actual sync, reaction, and reconnection behavior
  before calling any milestone done.

## Out of Scope (for this spec)

- Any OTT platform other than JioHotstar.
- Mobile app or smart TV support.
- More than two participants per room.
- User accounts, persistence, or session history.
- Video/audio calling (webcam reactions) — emoji + chat only, per user choice.
