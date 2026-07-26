// Runs on the public tunnel /join page (loca.lt / trycloudflare.com).
//
// We deliberately do NOT open the relay connection here. At this point the only
// open tab is the tunnel page — there is no JioHotstar tab yet — so the server's
// initial `sync-state` (the host's movie URL + timestamp) would be broadcast to
// zero JioHotstar tabs and lost. Instead we hand the room + relay host to
// JioHotstar via query params and let the JioHotstar content script open the
// connection at the right moment, so the server's stored state is actually
// delivered and the guest is redirected onto the host's video.
(function () {
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room');
  if (!room) return;

  const host = window.location.host; // the tunnel host, e.g. abc123.loca.lt
  // Target hotstar.com directly (jiohotstar.com just redirects there, which can
  // drop our query params), landing on the India home so the content script can
  // pick up the party and redirect onto the host's title.
  const dest =
    'https://www.hotstar.com/in?party=' +
    encodeURIComponent(room) +
    '&host=' +
    encodeURIComponent(host);

  window.location.replace(dest);
})();
