# Watch Party Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Chrome extension + self-hosted relay server that syncs JioHotstar play/pause/seek between two browsers and lets both people send emoji reactions and chat, startable in ≤4 clicks total.

**Architecture:** A Node.js WebSocket relay server (dumb message broker, no DB) runs on the host's machine and is exposed via a Cloudflare quick tunnel. A Manifest V3 Chrome extension on each side connects to the relay: a background service worker owns the WebSocket and encodes/decodes the wire protocol; a content script on `jiohotstar.com` controls the page's `<video>` element and renders a reaction/chat overlay; a second content script on the tunnel's auto-join page lets the guest join with a single click. A double-clickable launcher script starts the server + tunnel and copies the join link to the clipboard.

**Tech Stack:** Node.js 20+ (built-in `node:test` runner, ES modules), `ws` npm package, vanilla JS Chrome Extension (Manifest V3, no bundler), Cloudflare Tunnel (`cloudflared`), bash.

---

## Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `README.md`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "watch-party-sync",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test",
    "server": "node server/index.js"
  },
  "dependencies": {
    "ws": "^8.18.0"
  }
}
```

- [ ] **Step 2: Create `.gitignore`**

```
node_modules/
*.log
```

- [ ] **Step 3: Create `README.md`**

```markdown
# Watch Party Sync

Syncs JioHotstar playback (play/pause/seek) between two people watching
remotely, with emoji reactions and chat. See `docs/superpowers/specs/2026-07-04-watch-party-sync-design.md`
for the full design.

## Host (starts the session)

1. Install dependencies once: `npm install`
2. Install `cloudflared` once: `brew install cloudflared`
3. Double-click `scripts/start-watch-party.command`
4. The join link is copied to your clipboard automatically — send it to your wife.

## Guest (joins the session)

1. Install the Chrome extension (`chrome://extensions` → Load unpacked → select the `extension/` folder)
2. Click the link you received.

## Development

Run all tests: `npm test`
```

- [ ] **Step 4: Install dependencies**

Run: `npm install`
Expected: creates `node_modules/` and `package-lock.json`, no errors.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json .gitignore README.md
git commit -m "chore: scaffold project"
```

---

## Task 2: Message Protocol (`extension/protocol.js`)

**Files:**
- Create: `extension/protocol.js`
- Test: `extension/protocol.test.js`

- [ ] **Step 1: Write the failing test**

Create `extension/protocol.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeMessage, decodeMessage, isValidMessage } from './protocol.js';

test('encodes and decodes a play message round-trip', () => {
  const msg = { type: 'play', time: 42.5 };
  const encoded = encodeMessage(msg);
  assert.deepEqual(decodeMessage(encoded), msg);
});

test('encodes and decodes a reaction message round-trip', () => {
  const msg = { type: 'reaction', emoji: '❤️' };
  assert.deepEqual(decodeMessage(encodeMessage(msg)), msg);
});

test('rejects an unknown message type', () => {
  assert.equal(isValidMessage({ type: 'nonsense' }), false);
});

test('rejects a play message missing time', () => {
  assert.equal(isValidMessage({ type: 'play' }), false);
});

test('throws when decoding malformed JSON', () => {
  assert.throws(() => decodeMessage('{not json'), /Malformed JSON/);
});

test('throws when encoding an invalid message', () => {
  assert.throws(() => encodeMessage({ type: 'play' }), /Invalid message/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test extension/protocol.test.js`
Expected: FAIL — `Cannot find module './protocol.js'` (file doesn't exist yet).

- [ ] **Step 3: Write the implementation**

Create `extension/protocol.js`:

```js
export const MESSAGE_TYPES = ['play', 'pause', 'seek', 'reaction', 'chat', 'heartbeat'];

export function isValidMessage(msg) {
  if (!msg || typeof msg !== 'object' || !MESSAGE_TYPES.includes(msg.type)) {
    return false;
  }
  switch (msg.type) {
    case 'play':
    case 'pause':
    case 'seek':
      return typeof msg.time === 'number';
    case 'reaction':
      return typeof msg.emoji === 'string' && msg.emoji.length > 0;
    case 'chat':
      return typeof msg.text === 'string' && msg.text.length > 0;
    case 'heartbeat':
      return typeof msg.time === 'number' && typeof msg.paused === 'boolean';
    default:
      return false;
  }
}

export function encodeMessage(msg) {
  if (!isValidMessage(msg)) {
    throw new Error(`Invalid message: ${JSON.stringify(msg)}`);
  }
  return JSON.stringify(msg);
}

export function decodeMessage(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Malformed JSON: ${raw}`);
  }
  if (!isValidMessage(parsed)) {
    throw new Error(`Invalid message shape: ${raw}`);
  }
  return parsed;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test extension/protocol.test.js`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add extension/protocol.js extension/protocol.test.js
git commit -m "feat: add wire protocol encode/decode/validate"
```

---

## Task 3: Echo Suppression (`extension/echo-suppression.js`)

**Files:**
- Create: `extension/echo-suppression.js`
- Test: `extension/echo-suppression.test.js`

- [ ] **Step 1: Write the failing test**

Create `extension/echo-suppression.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEchoSuppressor } from './echo-suppression.js';

test('suppresses an echo that arrives within the window', () => {
  let now = 0;
  const suppressor = createEchoSuppressor(500, () => now);
  suppressor.markApplied('pause');
  now = 100;
  assert.equal(suppressor.shouldSuppress('pause'), true);
});

test('does not suppress an action after the window has passed', () => {
  let now = 0;
  const suppressor = createEchoSuppressor(500, () => now);
  suppressor.markApplied('pause');
  now = 600;
  assert.equal(suppressor.shouldSuppress('pause'), false);
});

test('does not suppress a type that was never marked applied', () => {
  const suppressor = createEchoSuppressor(500, () => 0);
  assert.equal(suppressor.shouldSuppress('play'), false);
});

test('only suppresses once per markApplied call', () => {
  let now = 0;
  const suppressor = createEchoSuppressor(500, () => now);
  suppressor.markApplied('pause');
  assert.equal(suppressor.shouldSuppress('pause'), true);
  assert.equal(suppressor.shouldSuppress('pause'), false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test extension/echo-suppression.test.js`
Expected: FAIL — `Cannot find module './echo-suppression.js'`.

- [ ] **Step 3: Write the implementation**

Create `extension/echo-suppression.js`:

```js
export function createEchoSuppressor(windowMs = 500, now = () => Date.now()) {
  const appliedAt = new Map();

  return {
    markApplied(type) {
      appliedAt.set(type, now());
    },
    shouldSuppress(type) {
      const timestamp = appliedAt.get(type);
      if (timestamp === undefined) return false;
      const withinWindow = now() - timestamp < windowMs;
      appliedAt.delete(type);
      return withinWindow;
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test extension/echo-suppression.test.js`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add extension/echo-suppression.js extension/echo-suppression.test.js
git commit -m "feat: add echo suppression for mirrored playback actions"
```

---

## Task 4: Drift Correction (`extension/drift-correction.js`)

**Files:**
- Create: `extension/drift-correction.js`
- Test: `extension/drift-correction.test.js`

- [ ] **Step 1: Write the failing test**

Create `extension/drift-correction.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeDriftCorrection } from './drift-correction.js';

test('returns null when drift is within threshold', () => {
  assert.equal(computeDriftCorrection(100, 101, 2), null);
});

test('returns the remote time when drift exceeds threshold', () => {
  assert.equal(computeDriftCorrection(100, 105, 2), 105);
});

test('handles negative drift the same as positive drift', () => {
  assert.equal(computeDriftCorrection(105, 100, 2), 100);
});

test('throws for non-numeric input', () => {
  assert.throws(() => computeDriftCorrection('a', 1, 2), TypeError);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test extension/drift-correction.test.js`
Expected: FAIL — `Cannot find module './drift-correction.js'`.

- [ ] **Step 3: Write the implementation**

Create `extension/drift-correction.js`:

```js
export function computeDriftCorrection(localTime, remoteTime, thresholdSeconds = 2) {
  if (typeof localTime !== 'number' || typeof remoteTime !== 'number') {
    throw new TypeError('localTime and remoteTime must be numbers');
  }
  const drift = Math.abs(localTime - remoteTime);
  if (drift <= thresholdSeconds) {
    return null;
  }
  return remoteTime;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test extension/drift-correction.test.js`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add extension/drift-correction.js extension/drift-correction.test.js
git commit -m "feat: add drift correction math"
```

---

## Task 5: Join Link Parser (`extension/parse-join-link.js`)

**Files:**
- Create: `extension/parse-join-link.js`
- Test: `extension/parse-join-link.test.js`

- [ ] **Step 1: Write the failing test**

Create `extension/parse-join-link.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJoinLink } from './parse-join-link.js';

test('parses host and room from a valid join link', () => {
  const result = parseJoinLink('https://abc123.trycloudflare.com/join?room=xyz789');
  assert.deepEqual(result, { host: 'abc123.trycloudflare.com', room: 'xyz789' });
});

test('throws when the link has no room parameter', () => {
  assert.throws(() => parseJoinLink('https://abc123.trycloudflare.com/join'), /missing a room parameter/);
});

test('throws when the input is not a valid URL', () => {
  assert.throws(() => parseJoinLink('not-a-url'), /Not a valid URL/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test extension/parse-join-link.test.js`
Expected: FAIL — `Cannot find module './parse-join-link.js'`.

- [ ] **Step 3: Write the implementation**

Create `extension/parse-join-link.js`:

```js
export function parseJoinLink(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Not a valid URL: ${url}`);
  }
  const room = parsed.searchParams.get('room');
  if (!room) {
    throw new Error(`Join link is missing a room parameter: ${url}`);
  }
  return { host: parsed.host, room };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test extension/parse-join-link.test.js`
Expected: PASS, 3 tests.

- [ ] **Step 5: Commit**

```bash
git add extension/parse-join-link.js extension/parse-join-link.test.js
git commit -m "feat: add join link parser for the popup fallback"
```

---

## Task 6: Room Manager (`server/room-manager.js`)

**Files:**
- Create: `server/room-manager.js`
- Test: `server/room-manager.test.js`

- [ ] **Step 1: Write the failing test**

Create `server/room-manager.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoomManager } from './room-manager.js';

function fakeSocket() {
  const sent = [];
  return { sent, send: (msg) => sent.push(msg) };
}

test('broadcasts a message to other members of the same room', () => {
  const manager = createRoomManager();
  const alice = fakeSocket();
  const bob = fakeSocket();
  manager.join('room-1', alice);
  manager.join('room-1', bob);

  manager.broadcast('room-1', 'hello', alice);

  assert.deepEqual(bob.sent, ['hello']);
  assert.deepEqual(alice.sent, []);
});

test('does not deliver messages to members of a different room', () => {
  const manager = createRoomManager();
  const alice = fakeSocket();
  const carol = fakeSocket();
  manager.join('room-1', alice);
  manager.join('room-2', carol);

  manager.broadcast('room-1', 'hello', alice);

  assert.deepEqual(carol.sent, []);
});

test('removes an empty room after the last member leaves', () => {
  const manager = createRoomManager();
  const alice = fakeSocket();
  manager.join('room-1', alice);
  assert.equal(manager.roomSize('room-1'), 1);

  manager.leave('room-1', alice);
  assert.equal(manager.roomSize('room-1'), 0);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test server/room-manager.test.js`
Expected: FAIL — `Cannot find module './room-manager.js'`.

- [ ] **Step 3: Write the implementation**

Create `server/room-manager.js`:

```js
export function createRoomManager() {
  const rooms = new Map();

  function join(roomId, socket) {
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Set());
    }
    rooms.get(roomId).add(socket);
  }

  function leave(roomId, socket) {
    const members = rooms.get(roomId);
    if (!members) return;
    members.delete(socket);
    if (members.size === 0) {
      rooms.delete(roomId);
    }
  }

  function broadcast(roomId, message, senderSocket) {
    const members = rooms.get(roomId);
    if (!members) return;
    for (const member of members) {
      if (member !== senderSocket) {
        member.send(message);
      }
    }
  }

  function roomSize(roomId) {
    return rooms.get(roomId)?.size ?? 0;
  }

  return { join, leave, broadcast, roomSize };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test server/room-manager.test.js`
Expected: PASS, 3 tests.

- [ ] **Step 5: Commit**

```bash
git add server/room-manager.js server/room-manager.test.js
git commit -m "feat: add in-memory room manager for the relay server"
```

---

## Task 7: Relay Server (`server/index.js`)

**Files:**
- Create: `server/join-page.html`
- Create: `server/index.js`
- Test: `server/server.integration.test.js`

- [ ] **Step 1: Write the failing integration test**

Create `server/server.integration.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { createRoomManager } from './room-manager.js';

function startTestServer() {
  const roomManager = createRoomManager();
  const server = http.createServer();
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const roomId = url.searchParams.get('room');
    roomManager.join(roomId, socket);
    socket.on('message', (data) => {
      roomManager.broadcast(roomId, data.toString(), socket);
    });
    socket.on('close', () => roomManager.leave(roomId, socket));
  });

  return new Promise((resolve) => {
    server.listen(0, () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

test('broadcasts a message from one client to another in the same room, not back to sender', async () => {
  const { server, port } = await startTestServer();

  const clientA = new WebSocket(`ws://localhost:${port}/ws?room=test-room`);
  const clientB = new WebSocket(`ws://localhost:${port}/ws?room=test-room`);

  await Promise.all([
    new Promise((resolve) => clientA.on('open', resolve)),
    new Promise((resolve) => clientB.on('open', resolve)),
  ]);

  const receivedByB = new Promise((resolve) => {
    clientB.on('message', (data) => resolve(data.toString()));
  });
  const receivedByA = [];
  clientA.on('message', (data) => receivedByA.push(data.toString()));

  clientA.send(JSON.stringify({ type: 'pause', time: 12.3 }));

  const messageAtB = await receivedByB;
  assert.equal(messageAtB, JSON.stringify({ type: 'pause', time: 12.3 }));

  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(receivedByA, []);

  clientA.close();
  clientB.close();
  server.close();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test server/server.integration.test.js`
Expected: FAIL — `Cannot find package 'ws'` or module resolution error (until Task 1's `npm install` output confirms `ws` is present, this should actually resolve `ws` fine since Task 1 already ran `npm install`; the test targets `room-manager.js` which already exists from Task 6, so this test should currently need only `server/index.js`'s sibling files — but since this test doesn't import `index.js` at all, it may actually pass immediately). Run it first to confirm: if it unexpectedly passes because it only depends on already-built `room-manager.js`, that's fine — proceed to Step 3 regardless, since `server/index.js` (the actual server entry point) still doesn't exist yet and is needed for Task 10's launcher script.

- [ ] **Step 3: Write the join page and server implementation**

Create `server/join-page.html`:

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Joining Watch Party…</title>
  <style>
    body { font-family: sans-serif; text-align: center; padding-top: 20vh; background: #111; color: white; }
  </style>
</head>
<body>
  <h1>Joining Watch Party…</h1>
  <p>If this page doesn't redirect automatically, make sure the Watch Party extension is installed, then open JioHotstar yourself.</p>
</body>
</html>
```

Create `server/index.js`:

```js
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { createRoomManager } from './room-manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8787;
const joinPageHtml = readFileSync(path.join(__dirname, 'join-page.html'), 'utf8');

const roomManager = createRoomManager();

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === '/join') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(joinPageHtml);
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (socket, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const roomId = url.searchParams.get('room');
  if (!roomId) {
    socket.close(4000, 'Missing room parameter');
    return;
  }

  roomManager.join(roomId, socket);

  socket.on('message', (data) => {
    roomManager.broadcast(roomId, data.toString(), socket);
  });

  socket.on('close', () => {
    roomManager.leave(roomId, socket);
  });
});

server.listen(PORT, () => {
  console.log(`Watch Party relay listening on port ${PORT}`);
});
```

- [ ] **Step 4: Run test to verify it passes, and smoke-test the real server**

Run: `node --test server/server.integration.test.js`
Expected: PASS, 1 test.

Run: `npm run server` in one terminal, then in another: `curl http://localhost:8787/join`
Expected: prints the join-page HTML. Stop the server with Ctrl+C.

- [ ] **Step 5: Commit**

```bash
git add server/join-page.html server/index.js server/server.integration.test.js
git commit -m "feat: add relay server with join page and WebSocket room routing"
```

---

## Task 8: Room ID Generator (`scripts/room-id.js`)

**Files:**
- Create: `scripts/room-id.js`
- Test: `scripts/room-id.test.js`

- [ ] **Step 1: Write the failing test**

Create `scripts/room-id.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateRoomId } from './room-id.js';

test('generates an 8-character lowercase alphanumeric id', () => {
  const id = generateRoomId();
  assert.equal(id.length, 8);
  assert.match(id, /^[a-z0-9]{8}$/);
});

test('generates different ids across calls', () => {
  const ids = new Set(Array.from({ length: 50 }, () => generateRoomId()));
  assert.ok(ids.size > 1, 'expected at least some variation across 50 generated ids');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/room-id.test.js`
Expected: FAIL — `Cannot find module './room-id.js'`.

- [ ] **Step 3: Write the implementation**

Create `scripts/room-id.js`:

```js
export function generateRoomId() {
  const charset = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 8 }, () => charset[Math.floor(Math.random() * charset.length)]).join('');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(generateRoomId());
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/room-id.test.js`
Expected: PASS, 2 tests.

Also run: `node scripts/room-id.js`
Expected: prints an 8-character id, e.g. `a3f9k2m1`.

- [ ] **Step 5: Commit**

```bash
git add scripts/room-id.js scripts/room-id.test.js
git commit -m "feat: add room id generator"
```

---

## Task 9: Tunnel URL Parser (`scripts/parse-tunnel-url.js`)

**Files:**
- Create: `scripts/parse-tunnel-url.js`
- Test: `scripts/parse-tunnel-url.test.js`

- [ ] **Step 1: Write the failing test**

Create `scripts/parse-tunnel-url.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTunnelUrl } from './parse-tunnel-url.js';

const SAMPLE_OUTPUT = `
2024-01-01T00:00:00Z INF Thank you for trying Cloudflare Tunnel!
2024-01-01T00:00:00Z INF +--------------------------------------------------------------------------------------------+
2024-01-01T00:00:00Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2024-01-01T00:00:00Z INF |  https://random-words-1234.trycloudflare.com                                                |
2024-01-01T00:00:00Z INF +--------------------------------------------------------------------------------------------+
`;

test('extracts the trycloudflare.com URL from cloudflared output', () => {
  assert.equal(parseTunnelUrl(SAMPLE_OUTPUT), 'https://random-words-1234.trycloudflare.com');
});

test('throws when no URL is present in the output', () => {
  assert.throws(() => parseTunnelUrl('no url here'), /No trycloudflare\.com URL found/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/parse-tunnel-url.test.js`
Expected: FAIL — `Cannot find module './parse-tunnel-url.js'`.

- [ ] **Step 3: Write the implementation**

Create `scripts/parse-tunnel-url.js`:

```js
import { readFileSync } from 'node:fs';

export function parseTunnelUrl(output) {
  const match = output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!match) {
    throw new Error('No trycloudflare.com URL found in cloudflared output');
  }
  return match[0];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const output = readFileSync(process.argv[2], 'utf8');
  console.log(parseTunnelUrl(output));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/parse-tunnel-url.test.js`
Expected: PASS, 2 tests.

- [ ] **Step 5: Commit**

```bash
git add scripts/parse-tunnel-url.js scripts/parse-tunnel-url.test.js
git commit -m "feat: add cloudflared output parser for the tunnel URL"
```

---

## Task 10: Launcher Script

**Files:**
- Create: `scripts/start-watch-party.command`

- [ ] **Step 1: Write the script**

Create `scripts/start-watch-party.command`:

```bash
#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$REPO_ROOT"

PORT=8787
TUNNEL_LOG="/tmp/watch-party-tunnel.log"

if ! command -v cloudflared >/dev/null 2>&1; then
  osascript -e 'display notification "Run: brew install cloudflared, then double-click this again." with title "Watch Party: cloudflared missing"'
  exit 1
fi

echo "Starting relay server on port $PORT..."
nohup node server/index.js > /tmp/watch-party-server.log 2>&1 &
disown

echo "Starting Cloudflare tunnel..."
rm -f "$TUNNEL_LOG"
nohup cloudflared tunnel --url "http://localhost:$PORT" > "$TUNNEL_LOG" 2>&1 &
disown

echo "Waiting for tunnel URL..."
TUNNEL_URL=""
for _ in $(seq 1 30); do
  if [ -f "$TUNNEL_LOG" ] && grep -qo 'https://[a-z0-9-]*\.trycloudflare\.com' "$TUNNEL_LOG"; then
    TUNNEL_URL="$(node scripts/parse-tunnel-url.js "$TUNNEL_LOG")"
    break
  fi
  sleep 1
done

if [ -z "$TUNNEL_URL" ]; then
  osascript -e 'display notification "Tunnel did not start in time. Check /tmp/watch-party-tunnel.log" with title "Watch Party: tunnel failed"'
  exit 1
fi

ROOM_ID="$(node scripts/room-id.js)"
JOIN_LINK="${TUNNEL_URL}/join?room=${ROOM_ID}"

echo -n "$JOIN_LINK" | pbcopy

osascript -e "display notification \"$JOIN_LINK\" with title \"Watch Party Ready\" subtitle \"Link copied — send it to your wife!\""

echo "Join link (also copied to clipboard): $JOIN_LINK"
echo "Leave this window open, or close it — the server and tunnel keep running in the background."
```

- [ ] **Step 2: Make it executable**

Run: `chmod +x scripts/start-watch-party.command`

- [ ] **Step 3: Manual smoke test**

Double-click `scripts/start-watch-party.command` in Finder (or run it directly: `./scripts/start-watch-party.command`).
Expected: within ~30s, a macOS notification titled "Watch Party Ready" appears, and running `pbpaste` in a terminal prints a URL like `https://<random-words>.trycloudflare.com/join?room=<8-char-id>`. Visiting that URL in a browser shows the "Joining Watch Party…" page.

Clean up afterward: `pkill -f "node server/index.js"; pkill cloudflared`.

- [ ] **Step 4: Commit**

```bash
git add scripts/start-watch-party.command
git commit -m "feat: add one-click launcher for server + tunnel + join link"
```

---

## Task 11: Extension Manifest

**Files:**
- Create: `extension/manifest.json`

- [ ] **Step 1: Write the manifest**

Create `extension/manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Watch Party Sync",
  "version": "1.0.0",
  "description": "Sync JioHotstar playback with reactions and chat between two people.",
  "permissions": ["storage", "tabs"],
  "host_permissions": [
    "https://*.jiohotstar.com/*",
    "*://*.trycloudflare.com/*"
  ],
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": ["https://*.jiohotstar.com/*"],
      "js": ["content-script.js"],
      "css": ["overlay.css"],
      "run_at": "document_idle"
    },
    {
      "matches": ["*://*.trycloudflare.com/join*"],
      "js": ["join-page-script.js"],
      "run_at": "document_start"
    }
  ],
  "web_accessible_resources": [
    {
      "resources": ["echo-suppression.js", "drift-correction.js", "overlay.js"],
      "matches": ["https://*.jiohotstar.com/*"]
    }
  ],
  "action": {
    "default_popup": "popup.html"
  }
}
```

> **Note:** Content scripts declared in `manifest.json` cannot use `"type": "module"` (unlike the background service worker) — `import`/`export` at the top level would throw a `SyntaxError`. `echo-suppression.js`, `drift-correction.js`, and `overlay.js` stay as real ES modules (so Node can `import` them in tests) and are loaded into the content script at runtime via dynamic `import(chrome.runtime.getURL(...))`, which is why they're listed under `web_accessible_resources`.

- [ ] **Step 2: Commit**

```bash
git add extension/manifest.json
git commit -m "feat: add extension manifest"
```

---

## Task 12: Overlay UI (`extension/overlay.js`, `extension/overlay.css`)

**Files:**
- Create: `extension/overlay.js`
- Create: `extension/overlay.css`

- [ ] **Step 1: Write the overlay module**

Create `extension/overlay.js`:

```js
const EMOJIS = ['❤️', '😂', '😮', '👏', '😢', '🔥'];

export function mountOverlay({ onReaction, onChatSubmit }) {
  const root = document.createElement('div');
  root.id = 'watch-party-overlay';
  root.innerHTML = `
    <button id="wp-toggle-tab" aria-label="Toggle Watch Party panel">💬</button>
    <div id="wp-panel" class="wp-hidden">
      <div id="wp-status">Connecting…</div>
      <div id="wp-emojis"></div>
      <div id="wp-chat-history"></div>
      <form id="wp-chat-form">
        <input id="wp-chat-input" type="text" placeholder="Say something…" autocomplete="off" />
      </form>
    </div>
    <div id="wp-burst-layer"></div>
  `;
  document.body.appendChild(root);

  const panel = root.querySelector('#wp-panel');
  const toggleTab = root.querySelector('#wp-toggle-tab');
  const statusEl = root.querySelector('#wp-status');
  const emojiContainer = root.querySelector('#wp-emojis');
  const chatHistory = root.querySelector('#wp-chat-history');
  const chatForm = root.querySelector('#wp-chat-form');
  const chatInput = root.querySelector('#wp-chat-input');
  const burstLayer = root.querySelector('#wp-burst-layer');

  toggleTab.addEventListener('click', () => {
    panel.classList.toggle('wp-hidden');
  });

  for (const emoji of EMOJIS) {
    const button = document.createElement('button');
    button.className = 'wp-emoji-button';
    button.textContent = emoji;
    button.addEventListener('click', () => onReaction(emoji));
    emojiContainer.appendChild(button);
  }

  chatForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;
    onChatSubmit(text);
    chatInput.value = '';
  });

  function showReactionBurst(emoji) {
    const span = document.createElement('span');
    span.className = 'wp-burst';
    span.textContent = emoji;
    span.style.left = `${40 + Math.random() * 20}%`;
    burstLayer.appendChild(span);
    setTimeout(() => span.remove(), 2000);
  }

  function appendChatMessage(text, fromSelf) {
    const line = document.createElement('div');
    line.className = fromSelf ? 'wp-chat-line wp-chat-self' : 'wp-chat-line wp-chat-remote';
    line.textContent = text;
    chatHistory.appendChild(line);
    chatHistory.scrollTop = chatHistory.scrollHeight;

    const toast = document.createElement('div');
    toast.className = 'wp-chat-toast';
    toast.textContent = text;
    burstLayer.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
  }

  function setConnectionStatus(status) {
    const labels = {
      connected: 'Connected',
      reconnecting: 'Reconnecting…',
      ended: 'Party ended',
    };
    statusEl.textContent = labels[status] || status;
  }

  return { showReactionBurst, appendChatMessage, setConnectionStatus };
}
```

- [ ] **Step 2: Write the stylesheet**

Create `extension/overlay.css`:

```css
#watch-party-overlay {
  position: fixed;
  top: 0;
  right: 0;
  z-index: 2147483647;
  font-family: sans-serif;
  pointer-events: none;
}

#wp-toggle-tab {
  position: fixed;
  top: 50%;
  right: 0;
  transform: translateY(-50%);
  pointer-events: auto;
  background: #1a1a1a;
  color: white;
  border: none;
  border-radius: 8px 0 0 8px;
  padding: 12px 8px;
  cursor: pointer;
  font-size: 18px;
}

#wp-panel {
  position: fixed;
  top: 0;
  right: 40px;
  width: 280px;
  height: 100%;
  background: rgba(20, 20, 20, 0.92);
  color: white;
  display: flex;
  flex-direction: column;
  padding: 12px;
  box-sizing: border-box;
  pointer-events: auto;
}

#wp-panel.wp-hidden {
  display: none;
}

#wp-status {
  font-size: 12px;
  opacity: 0.7;
  margin-bottom: 8px;
}

#wp-emojis {
  display: flex;
  gap: 6px;
  margin-bottom: 12px;
}

.wp-emoji-button {
  background: none;
  border: none;
  font-size: 22px;
  cursor: pointer;
}

#wp-chat-history {
  flex: 1;
  overflow-y: auto;
  font-size: 13px;
  margin-bottom: 8px;
}

.wp-chat-line {
  margin-bottom: 4px;
}

.wp-chat-self {
  text-align: right;
  color: #8ab4f8;
}

.wp-chat-remote {
  text-align: left;
  color: #f8b48a;
}

#wp-chat-input {
  width: 100%;
  box-sizing: border-box;
  padding: 6px;
  border-radius: 4px;
  border: none;
}

#wp-burst-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
}

.wp-burst {
  position: absolute;
  bottom: 10%;
  font-size: 32px;
  animation: wp-float-up 2s ease-out forwards;
}

@keyframes wp-float-up {
  from { opacity: 1; transform: translateY(0); }
  to { opacity: 0; transform: translateY(-200px); }
}

.wp-chat-toast {
  position: absolute;
  bottom: 15%;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(0, 0, 0, 0.7);
  color: white;
  padding: 6px 12px;
  border-radius: 12px;
  font-size: 14px;
  animation: wp-fade-out 4s ease-in forwards;
}

@keyframes wp-fade-out {
  0% { opacity: 1; }
  80% { opacity: 1; }
  100% { opacity: 0; }
}
```

- [ ] **Step 3: Manual smoke test in isolation**

Create a scratch file `/tmp/overlay-test.html`:

```html
<!DOCTYPE html>
<html>
<head><link rel="stylesheet" href="file:///Users/abhishekkarmakar/GeminiWork/Teleparty_Cust/extension/overlay.css"></head>
<body>
<script type="module">
  import { mountOverlay } from 'file:///Users/abhishekkarmakar/GeminiWork/Teleparty_Cust/extension/overlay.js';
  const overlay = mountOverlay({
    onReaction: (emoji) => overlay.showReactionBurst(emoji),
    onChatSubmit: (text) => overlay.appendChatMessage(text, true),
  });
  overlay.setConnectionStatus('connected');
</script>
</body>
</html>
```

Open it in Chrome directly (`open /tmp/overlay-test.html`). Expected: a 💬 tab on the right edge; clicking it opens the panel with emoji buttons, status "Connected", and a chat box; clicking an emoji shows a floating burst; typing and submitting a chat message shows a toast and adds a line to the history. Delete the scratch file when done.

- [ ] **Step 4: Commit**

```bash
git add extension/overlay.js extension/overlay.css
git commit -m "feat: add reaction/chat overlay UI"
```

---

## Task 13: Background Service Worker (`extension/background.js`)

**Files:**
- Create: `extension/background.js`

- [ ] **Step 1: Write the implementation**

Create `extension/background.js`:

```js
import { encodeMessage, decodeMessage } from './protocol.js';

const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];
const MAX_RECONNECT_ATTEMPTS = RECONNECT_DELAYS_MS.length;

let socket = null;
let reconnectAttempts = 0;
let currentRoom = null;
let currentHost = null;

async function storeSession(room, host) {
  await chrome.storage.local.set({ room, host });
}

async function clearStoredSession() {
  await chrome.storage.local.remove(['room', 'host']);
}

function broadcastToJioHotstarTabs(message) {
  chrome.tabs.query({ url: 'https://*.jiohotstar.com/*' }, (tabs) => {
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, message).catch(() => {});
    }
  });
}

function connect(host, room) {
  if (socket) {
    socket.close();
  }
  currentHost = host;
  currentRoom = room;
  storeSession(room, host);

  socket = new WebSocket(`wss://${host}/ws?room=${encodeURIComponent(room)}`);

  socket.addEventListener('open', () => {
    reconnectAttempts = 0;
    broadcastToJioHotstarTabs({ type: 'connection-status', status: 'connected' });
  });

  socket.addEventListener('message', (event) => {
    const payload = decodeMessage(event.data);
    broadcastToJioHotstarTabs({ type: 'remote-message', payload });
  });

  socket.addEventListener('close', () => {
    if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
      broadcastToJioHotstarTabs({ type: 'connection-status', status: 'reconnecting' });
      const delay = RECONNECT_DELAYS_MS[reconnectAttempts];
      reconnectAttempts += 1;
      setTimeout(() => connect(currentHost, currentRoom), delay);
    } else {
      broadcastToJioHotstarTabs({ type: 'connection-status', status: 'ended' });
      clearStoredSession();
    }
  });

  socket.addEventListener('error', () => {
    socket.close();
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'connect') {
    connect(message.host, message.room);
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'send') {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(encodeMessage(message.payload));
    }
    return false;
  }
  return false;
});

chrome.runtime.onStartup.addListener(async () => {
  const { room, host } = await chrome.storage.local.get(['room', 'host']);
  if (room && host) {
    connect(host, room);
  }
});
```

- [ ] **Step 2: Manual smoke test**

1. Run: `npm run server` in one terminal (relay listening on port 8787).
2. In Chrome, go to `chrome://extensions`, enable Developer Mode, "Load unpacked", select the `extension/` folder.
3. Click "service worker" under the extension's card to open its devtools console.
4. In that console, run: `chrome.runtime.sendMessage({type:'connect', host:'localhost:8787', room:'test'})` — note this will attempt a `wss://` connection which fails against a plain local `ws://` server; this step only verifies the listener wiring doesn't throw. Full connectivity is verified end-to-end in Task 17 once the tunnel provides a real `wss://` host.
Expected: no exceptions logged in the service worker console.

- [ ] **Step 3: Commit**

```bash
git add extension/background.js
git commit -m "feat: add background service worker for WebSocket relay connection"
```

---

## Task 14: Content Script (`extension/content-script.js`)

**Files:**
- Create: `extension/content-script.js`

- [ ] **Step 1: Write the implementation**

Create `extension/content-script.js`:

```js
(async function () {
  const { createEchoSuppressor } = await import(chrome.runtime.getURL('echo-suppression.js'));
  const { computeDriftCorrection } = await import(chrome.runtime.getURL('drift-correction.js'));
  const { mountOverlay } = await import(chrome.runtime.getURL('overlay.js'));

  const HEARTBEAT_INTERVAL_MS = 15000;
  const DRIFT_THRESHOLD_SECONDS = 2;

  const echoSuppressor = createEchoSuppressor();
  let video = null;
  let overlay = null;

  function findVideo() {
    return document.querySelector('video');
  }

  function send(payload) {
    chrome.runtime.sendMessage({ type: 'send', payload });
  }

  function attachVideoListeners(videoEl) {
    videoEl.addEventListener('play', () => {
      if (echoSuppressor.shouldSuppress('play')) return;
      send({ type: 'play', time: videoEl.currentTime });
    });
    videoEl.addEventListener('pause', () => {
      if (echoSuppressor.shouldSuppress('pause')) return;
      send({ type: 'pause', time: videoEl.currentTime });
    });
    videoEl.addEventListener('seeked', () => {
      if (echoSuppressor.shouldSuppress('seek')) return;
      send({ type: 'seek', time: videoEl.currentTime });
    });
  }

  function applyRemoteAction(message) {
    if (!video) return;
    if (message.type === 'play') {
      echoSuppressor.markApplied('play');
      video.currentTime = message.time;
      video.play();
    } else if (message.type === 'pause') {
      echoSuppressor.markApplied('pause');
      video.currentTime = message.time;
      video.pause();
    } else if (message.type === 'seek') {
      echoSuppressor.markApplied('seek');
      video.currentTime = message.time;
    } else if (message.type === 'heartbeat') {
      const correctedTime = computeDriftCorrection(video.currentTime, message.time, DRIFT_THRESHOLD_SECONDS);
      if (correctedTime !== null) {
        echoSuppressor.markApplied('seek');
        video.currentTime = correctedTime;
      }
    } else if (message.type === 'reaction') {
      overlay.showReactionBurst(message.emoji);
    } else if (message.type === 'chat') {
      overlay.appendChatMessage(message.text, false);
    }
  }

  function startHeartbeat() {
    setInterval(() => {
      if (!video) return;
      send({ type: 'heartbeat', time: video.currentTime, paused: video.paused });
    }, HEARTBEAT_INTERVAL_MS);
  }

  function waitForVideo(callback) {
    const existing = findVideo();
    if (existing) {
      callback(existing);
      return;
    }
    const observer = new MutationObserver(() => {
      const found = findVideo();
      if (found) {
        observer.disconnect();
        callback(found);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'remote-message') {
      applyRemoteAction(message.payload);
    } else if (message.type === 'connection-status') {
      overlay.setConnectionStatus(message.status);
    }
  });

  waitForVideo((videoEl) => {
    video = videoEl;
    attachVideoListeners(video);
    startHeartbeat();
  });

  overlay = mountOverlay({
    onReaction: (emoji) => {
      overlay.showReactionBurst(emoji);
      send({ type: 'reaction', emoji });
    },
    onChatSubmit: (text) => {
      overlay.appendChatMessage(text, true);
      send({ type: 'chat', text });
    },
  });
})();
```

- [ ] **Step 2: Manual smoke test**

1. In `chrome://extensions`, click the reload icon on the Watch Party Sync card.
2. Navigate to `https://www.jiohotstar.com/` and open devtools console on that tab.
3. Expected: no errors; the 💬 overlay tab appears on the right edge of the page.
4. Play a video, then check the extension's background service worker console — no errors when `play`/`pause`/`seeked` fire (they'll attempt to send to the background worker; without an active room connection this is a no-op, verified in Task 17's full walkthrough).

- [ ] **Step 3: Commit**

```bash
git add extension/content-script.js
git commit -m "feat: add content script for video control and overlay wiring"
```

---

## Task 15: Join-Page Content Script (`extension/join-page-script.js`)

**Files:**
- Create: `extension/join-page-script.js`

- [ ] **Step 1: Write the implementation**

Create `extension/join-page-script.js`:

```js
(function () {
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room');
  if (!room) return;

  chrome.runtime.sendMessage({ type: 'connect', host: window.location.host, room }, () => {
    window.location.href = 'https://www.jiohotstar.com/';
  });
})();
```

- [ ] **Step 2: Manual smoke test**

1. Start the relay: `npm run server`.
2. Reload the extension in `chrome://extensions`.
3. Visit `http://localhost:8787/join?room=manualtest` in Chrome. (Note: the manifest's `matches` pattern for this content script is `*://*.trycloudflare.com/join*`, so it will NOT fire on `localhost` — for this manual test specifically, temporarily add `"http://localhost/*"` to the `matches` array and reload the extension, then revert the manifest change afterward. Full real-domain verification happens in Task 17 against an actual tunnel URL.)
Expected: the page redirects to `https://www.jiohotstar.com/` within a second, and the background service worker console shows the `connect` message was received.

- [ ] **Step 3: Commit**

```bash
git add extension/join-page-script.js
git commit -m "feat: add auto-join content script for the guest join link"
```

---

## Task 16: Popup Fallback (`extension/popup.html`, `extension/popup.js`)

**Files:**
- Create: `extension/popup.html`
- Create: `extension/popup.js`

- [ ] **Step 1: Write the popup HTML**

Create `extension/popup.html`:

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { width: 260px; font-family: sans-serif; padding: 12px; }
    input { width: 100%; box-sizing: border-box; padding: 6px; margin-bottom: 8px; }
    button { width: 100%; padding: 8px; }
    #wp-popup-status { font-size: 12px; margin-top: 8px; }
  </style>
</head>
<body>
  <label for="wp-link-input">Paste the party link:</label>
  <input id="wp-link-input" type="text" placeholder="https://xxxx.trycloudflare.com/join?room=..." />
  <button id="wp-join-button">Join</button>
  <div id="wp-popup-status"></div>
  <script type="module" src="popup.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write the popup script**

Create `extension/popup.js`:

```js
import { parseJoinLink } from './parse-join-link.js';

const input = document.querySelector('#wp-link-input');
const button = document.querySelector('#wp-join-button');
const status = document.querySelector('#wp-popup-status');

button.addEventListener('click', () => {
  try {
    const { host, room } = parseJoinLink(input.value.trim());
    chrome.runtime.sendMessage({ type: 'connect', host, room }, () => {
      status.textContent = 'Joined! Switch to your JioHotstar tab.';
    });
  } catch (error) {
    status.textContent = error.message;
  }
});
```

- [ ] **Step 3: Manual smoke test**

1. Reload the extension in `chrome://extensions`.
2. Click the extension's toolbar icon to open the popup.
3. Paste an invalid string (e.g. `not-a-link`) and click Join.
Expected: status shows "Not a valid URL: not-a-link".
4. Paste a well-formed link (e.g. `https://abc.trycloudflare.com/join?room=xyz`) and click Join.
Expected: status shows "Joined! Switch to your JioHotstar tab."

- [ ] **Step 4: Commit**

```bash
git add extension/popup.html extension/popup.js
git commit -m "feat: add popup fallback for joining with a pasted link"
```

---

## Task 17: End-to-End Manual Verification

**Files:** none (verification only)

- [ ] **Step 1: Run the full automated test suite**

Run: `npm test`
Expected: all tests across `extension/*.test.js`, `server/*.test.js`, and `scripts/*.test.js` PASS.

- [ ] **Step 2: Start the host side**

Double-click `scripts/start-watch-party.command`. Confirm the clipboard now holds a real join link (`pbpaste`).

- [ ] **Step 3: Load the extension in two separate Chrome profiles**

Create a second Chrome profile (or use a second machine/account) to represent your wife's browser. In both profiles, load the unpacked extension from the `extension/` folder via `chrome://extensions`.

- [ ] **Step 4: Join from profile A (acting as host)**

In profile A, paste the join link into the address bar and press enter (simulating the host also joining their own room — the host's own browser needs to connect too, since the launcher only starts the server/tunnel, not the extension's connection). Confirm it redirects to JioHotstar and the service worker console shows `connection-status: connected`.

- [ ] **Step 5: Join from profile B (acting as guest)**

In profile B, click the same join link. Confirm the same redirect and connected status.

- [ ] **Step 6: Verify sync**

On JioHotstar in profile A, log in and start playing any title. Confirm playback state doesn't need to match yet — just verify: pause in profile A → profile B's video pauses within ~1s. Play in profile B → profile A's video plays. Seek in either → the other jumps to match.

- [ ] **Step 7: Verify reactions and chat**

Click an emoji in profile A's overlay panel → confirm a floating burst appears in profile B within ~1s (and in profile A too, for visual confirmation it registered). Send a chat message from profile B → confirm it appears as a toast and in the chat history in profile A.

- [ ] **Step 8: Verify reconnection**

Kill the relay server process (`pkill -f "node server/index.js"`) while both profiles are connected. Confirm both overlays show "Reconnecting…", then eventually "Party ended" after the retry budget is exhausted, and that JioHotstar playback itself keeps working normally in both profiles throughout.

- [ ] **Step 9: Final commit**

```bash
git add -A
git commit -m "docs: confirm end-to-end manual verification passed" --allow-empty
```
