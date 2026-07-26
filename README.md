# AKParty (JioHotstar Watch Party)

Syncs JioHotstar playback (play / pause / seek) between two people watching
remotely, with a presence pill, emoji reactions, and live chat. JioHotstar
serves its player from `hotstar.com` (`jiohotstar.com` just redirects there), so
the extension runs on both domains.

> Note: AKParty syncs *playback control*, not the video stream. Each person needs
> their own JioHotstar login/subscription.

## One-time setup (both computers)

1. Install dependencies (host only): `npm install`
2. Install cloudflared (host only, one-time): `brew install cloudflared`.
   This provides the public tunnel; it passes WebSockets reliably (localtunnel
   does not, which breaks sync).
3. Load the Chrome extension in **each** browser/profile that will take part:
   `chrome://extensions` → turn on **Developer mode** → **Load unpacked** →
   select this repo's `extension/` folder.
   - After pulling new changes, click the ↻ **Reload** icon on the AKParty card,
     then reload any open JioHotstar tab.

## Host (starts the session)

1. **Start the relay.** Double-click `scripts/start-watch-party.command`. It
   launches the local relay server (port 8787) plus a public tunnel, copies the
   invite link to your clipboard, and shows an "AKParty Ready" notification.
   Leave that Terminal window open for the whole party.
2. **Open the title.** Go to JioHotstar and start playing what you want to watch
   together.
3. **Start the party.** Click the **AKParty** toolbar icon → **Start Party**. It
   connects your browser to the room and copies the invite link
   (`https://…trycloudflare.com/join?room=…`). The presence pill (top-right) and the 💬
   chat tab appear on the page.
4. **Send the link** to your guest.
5. **Just watch.** Your play / pause / seek sync to the guest automatically. Keep
   the JioHotstar tab in the foreground for the tightest sync.

## Guest (joins the session)

1. Make sure the AKParty extension is loaded (see one-time setup).
2. **Click the link** the host sent.
3. You're redirected to JioHotstar and then **automatically onto the host's exact
   title**. Sign in to your own JioHotstar account if prompted.
4. You're synced — the video jumps to the host's current position and follows
   their play / pause / seek. Use the 💬 tab for chat and the emoji row for
   reactions. Either side can control playback.

## Ending the party

- Either person: click the AKParty icon → **Leave Party**.
- Host: close the Terminal window to stop the relay server and tunnel.

## Good to know

- The public tunnel URL and room code change every time you run the `.command`,
  so you generate a fresh invite link each session.
- If sync ever stalls, reload the JioHotstar tab — it re-syncs to the host on
  load.
- For same-machine or LAN testing you can skip the tunnel: with the relay
  running, a link of the form
  `https://www.hotstar.com/in?party=<room>&host=localhost:8787` will connect
  another profile on the same computer.

## Development

Run all tests: `npm test`
