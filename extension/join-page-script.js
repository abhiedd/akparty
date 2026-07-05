(function () {
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room');
  if (!room) return;

  chrome.runtime.sendMessage({ type: 'connect', host: window.location.host, room }, () => {
    window.location.href = 'https://www.jiohotstar.com/';
  });
})();
