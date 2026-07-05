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

pkill -f "node server/index.js" 2>/dev/null || true
pkill -f "cloudflared tunnel --url" 2>/dev/null || true
sleep 1

echo "Starting relay server on port $PORT..."
nohup node server/index.js > /tmp/watch-party-server.log 2>&1 &
NODE_PID=$!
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

if ! kill -0 "$NODE_PID" 2>/dev/null; then
  osascript -e 'display notification "The relay server failed to start. Check /tmp/watch-party-server.log" with title "Watch Party: server failed"'
  exit 1
fi

ROOM_ID="$(node scripts/room-id.js)"
JOIN_LINK="${TUNNEL_URL}/join?room=${ROOM_ID}"

echo -n "$JOIN_LINK" | pbcopy

osascript -e "display notification \"$JOIN_LINK\" with title \"Watch Party Ready\" subtitle \"Link copied — send it to your wife!\""

echo "Join link (also copied to clipboard): $JOIN_LINK"
echo "Leave this window open, or close it — the server and tunnel keep running in the background."
