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
      echoSuppressor.markApplied('seek');
      video.currentTime = message.time;
      video.play();
    } else if (message.type === 'pause') {
      echoSuppressor.markApplied('pause');
      echoSuppressor.markApplied('seek');
      video.currentTime = message.time;
      video.pause();
    } else if (message.type === 'seek') {
      echoSuppressor.markApplied('seek');
      video.currentTime = message.time;
    } else if (message.type === 'heartbeat') {
      if (!Number.isFinite(video.currentTime)) return;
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
