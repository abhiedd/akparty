#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$REPO_ROOT"

PORT=8787
TUNNEL_LOG="/tmp/watch-party-tunnel.log"

# Stop any relay/tunnel left over from a previous run, then wait until the port
# is actually free. A lingering server still holding :$PORT is the usual cause
# of "server failed" (EADDRINUSE).
pkill -f "node server/index.js" 2>/dev/null || true
pkill -f "localtunnel --port" 2>/dev/null || true
pkill -f "cloudflared tunnel --url" 2>/dev/null || true
for _ in 1 2 3 4 5 6 7 8 9 10; do
  PIDS="$(lsof -ti tcp:$PORT 2>/dev/null || true)"
  [ -z "$PIDS" ] && break
  kill -9 $PIDS 2>/dev/null || true
  sleep 1
done

echo "Starting relay server on port $PORT..."
nohup node server/index.js > /tmp/watch-party-server.log 2>&1 &
NODE_PID=$!
disown

echo "Starting public tunnel..."
rm -f "$TUNNEL_LOG"
# cloudflared proxies WebSockets cleanly and has no interstitial page, which
# localtunnel does not — the WS is what carries the sync, so we require it.
# Resolve cloudflared by absolute path too — a double-clicked .command often has
# a minimal PATH that excludes Homebrew's bin, so `command -v cloudflared` can
# fail even when it is installed.
CF=""
for c in cloudflared /opt/homebrew/bin/cloudflared /usr/local/bin/cloudflared; do
  if command -v "$c" >/dev/null 2>&1; then CF="$(command -v "$c")"; break; fi
  [ -x "$c" ] && { CF="$c"; break; }
done
if [ -z "$CF" ]; then
  osascript -e 'display notification "Install it first: brew install cloudflared" with title "AKParty: cloudflared is required"'
  echo "cloudflared is required (localtunnel does not reliably pass WebSockets)."
  echo "Install it once with:  brew install cloudflared"
  exit 1
fi
nohup "$CF" tunnel --url "http://localhost:$PORT" > "$TUNNEL_LOG" 2>&1 &
disown

echo "Waiting for tunnel URL..."
TUNNEL_URL=""
for _ in $(seq 1 30); do
  if [ -f "$TUNNEL_LOG" ] && grep -qo 'https://[a-z0-9-]*\.\(loca\.lt\|trycloudflare\.com\)' "$TUNNEL_LOG"; then
    TUNNEL_URL="$(node scripts/parse-tunnel-url.js "$TUNNEL_LOG")"
    break
  fi
  sleep 1
done

if [ -z "$TUNNEL_URL" ]; then
  osascript -e 'display notification "Tunnel did not start in time. Check /tmp/watch-party-tunnel.log" with title "AKParty: tunnel failed"'
  exit 1
fi

if ! kill -0 "$NODE_PID" 2>/dev/null; then
  osascript -e 'display notification "The relay server failed to start. Check /tmp/watch-party-server.log" with title "AKParty: server failed"'
  exit 1
fi

ROOM_ID="$(node scripts/room-id.js)"
JOIN_LINK="${TUNNEL_URL}/join?room=${ROOM_ID}"
PUBLIC_HOST="$(echo "$TUNNEL_URL" | sed -E 's#^https?://##')"

# Register the room + public host with the relay so the extension popup can
# adopt this session (auto-join the same room) and produce a correct invite link.
curl -s -X POST "http://localhost:${PORT}/session" \
  -H 'Content-Type: application/json' \
  -d "{\"room\":\"${ROOM_ID}\",\"host\":\"${PUBLIC_HOST}\"}" >/dev/null 2>&1 || true

echo -n "$JOIN_LINK" | pbcopy

osascript -e "display notification \"$JOIN_LINK\" with title \"AKParty Ready\" subtitle \"Link copied — send it to your guest!\""

echo "Join link (also copied to clipboard): $JOIN_LINK"
echo "Leave this window open, or close it — the server and tunnel keep running in the background."
