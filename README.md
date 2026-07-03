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
