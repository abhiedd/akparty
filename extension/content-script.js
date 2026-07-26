(async function () {
  const { createEchoSuppressor } = await import(chrome.runtime.getURL('echo-suppression.js'));
  const { computeDriftCorrection } = await import(chrome.runtime.getURL('drift-correction.js'));
  const { mountOverlay } = await import(chrome.runtime.getURL('overlay.js'));

  const HEARTBEAT_INTERVAL_MS = 3000;
  const DRIFT_THRESHOLD_SECONDS = 1.5;

  const echoSuppressor = createEchoSuppressor();
  let video = null;
  let overlay = null;
  let pendingSync = null;
  // When we apply a remote pause/seek, the site's player often auto-resumes a
  // moment later. Until this timestamp, treat a local 'play' as that unwanted
  // auto-resume: re-assert pause instead of broadcasting a play.
  let suppressPlayUntil = 0;

  // Remember the party/host for this session so that a redirect onto the host's
  // video (or a JioHotstar-initiated bounce back to the homepage) never loses
  // the party context. Seeded from the URL below and from stored session state.
  let sessionParty = null;
  let sessionHost = null;
  try {
    chrome.storage?.local?.get(['room', 'host'], (data) => {
      if (chrome.runtime?.lastError || !data) return;
      sessionParty = sessionParty || data.room || null;
      sessionHost = sessionHost || data.host || null;
    });
  } catch {}

  let contextValid = true;
  let heartbeatTimer = null;
  let pollTimer = null;

  function findVideo() {
    return document.querySelector('video');
  }

  // All chrome.runtime messaging goes through here. After the extension is
  // reloaded or updated, the old content script still running in the page loses
  // its context and every chrome.* call throws "Extension context invalidated".
  // Catch that once, stop our timers, and go quiet instead of spamming the
  // console until the tab is reloaded with the fresh content script.
  function runtimeSendMessage(msg) {
    if (!contextValid) return;
    try {
      chrome.runtime.sendMessage(msg);
    } catch (e) {
      if (String(e && e.message).includes('Extension context invalidated')) {
        contextValid = false;
        clearInterval(heartbeatTimer);
        clearInterval(pollTimer);
      }
    }
  }

  function send(payload) {
    const payloadWithUrl = { url: window.location.href, ...payload };
    runtimeSendMessage({ type: 'send', payload: payloadWithUrl });
  }

  // JioHotstar serves the actual player from hotstar.com (jiohotstar.com just
  // redirects there), so both domains must be treated as valid party pages.
  const WATCH_DOMAIN_RE = /(?:^|\.)(?:jio)?hotstar\.com$/i;
  function isWatchUrl(url) {
    try {
      return WATCH_DOMAIN_RE.test(new URL(url).hostname);
    } catch {
      return false;
    }
  }

  function checkUrlRedirection(targetUrl) {
    if (!targetUrl || typeof targetUrl !== 'string' || !isWatchUrl(targetUrl)) return false;

    // Only ever redirect onto an actual player page (path ends in /watch). This
    // is the key guard: without it, peers redirect each other onto home/landing
    // pages (e.g. /in/home) that also live on the watch domain, yanking the host
    // off the video the moment a guest connects from the home page.
    let targetPath = '';
    try { targetPath = new URL(targetUrl).pathname; } catch { return false; }
    if (!/\/watch\/?$/.test(targetPath)) return false;

    const targetClean = targetUrl.split('?')[0].replace(/\/$/, '');
    const currentClean = window.location.href.split('?')[0].replace(/\/$/, '');

    if (targetClean !== currentClean) {
      const search = new URLSearchParams(window.location.search);
      const partyParam = search.get('party') || search.get('room') || sessionParty;
      const hostParam = search.get('host') || sessionHost;

      let redirectUrl = targetUrl.split('?')[0];
      const params = new URLSearchParams();
      if (partyParam) params.set('party', partyParam);
      if (hostParam) params.set('host', hostParam);
      const queryString = params.toString();
      if (queryString) redirectUrl += `?${queryString}`;

      console.log('[AKParty] Redirecting to host video page:', redirectUrl);
      window.location.href = redirectUrl;
      return true;
    }
    return false;
  }

  function safeSeek(videoEl, time) {
    if (!videoEl || !Number.isFinite(time)) return;
    if (videoEl.readyState >= 1) {
      videoEl.currentTime = time;
    } else {
      const onMetadata = () => {
        videoEl.currentTime = time;
        videoEl.removeEventListener('loadedmetadata', onMetadata);
      };
      videoEl.addEventListener('loadedmetadata', onMetadata);
    }
  }

  function safePlay(videoEl) {
    if (!videoEl) return;
    videoEl.play().catch(() => {
      videoEl.muted = true;
      videoEl.play().catch(() => {});
    });
  }

  function applyPendingSync(videoEl) {
    if (!pendingSync || !videoEl) return;
    const { time, paused } = pendingSync;
    pendingSync = null;
    // These are remote-driven changes: suppress the resulting local events so
    // the applied seek/play/pause is not echoed back to the room.
    echoSuppressor.markApplied('seek');
    safeSeek(videoEl, time);
    if (paused) {
      echoSuppressor.markApplied('pause');
      suppressPlayUntil = Date.now() + 1200;
      videoEl.pause();
    } else {
      suppressPlayUntil = 0;
      echoSuppressor.markApplied('play');
      safePlay(videoEl);
    }
  }

  function attachVideoListeners(videoEl) {
    if (videoEl._hasWpListeners) return;
    videoEl._hasWpListeners = true;

    videoEl.addEventListener('play', () => {
      if (Date.now() < suppressPlayUntil) {
        // Player auto-resumed right after a remote pause/seek — re-assert pause.
        echoSuppressor.markApplied('pause');
        videoEl.pause();
        return;
      }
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

    // Send initial sync state as soon as video is attached
    send({ type: 'sync-state', time: videoEl.currentTime, paused: videoEl.paused });
    applyPendingSync(videoEl);
  }

  function applyRemoteAction(message) {
    // 1. Auto-Redirect to Host's Video URL if guest is on a different page
    if (message.url) {
      const redirected = checkUrlRedirection(message.url);
      if (redirected) return;
    }

    // 2. Playback & Exact Timestamp Sync
    if (!video) {
      video = findVideo();
    }

    // Only stash a pending sync while the player is still mounting or has no
    // metadata yet. When the video is ready we apply the action immediately
    // below; re-stashing here would make the 1s poller re-seek (and echo) the
    // guest on every heartbeat, breaking the sub-1.5s drift tolerance.
    if (message.time !== undefined && (!video || video.readyState < 1)) {
      pendingSync = { time: message.time, paused: message.paused ?? false };
    }

    if (!video) return;

    if (message.type === 'play') {
      suppressPlayUntil = 0;
      echoSuppressor.markApplied('play');
      echoSuppressor.markApplied('seek');
      safeSeek(video, message.time);
      safePlay(video);
    } else if (message.type === 'pause') {
      echoSuppressor.markApplied('pause');
      echoSuppressor.markApplied('seek');
      suppressPlayUntil = Date.now() + 1200;
      safeSeek(video, message.time);
      video.pause();
    } else if (message.type === 'seek') {
      echoSuppressor.markApplied('seek');
      safeSeek(video, message.time);
    } else if (message.type === 'heartbeat' || message.type === 'sync-state') {
      if (!Number.isFinite(video.currentTime)) return;
      const correctedTime = computeDriftCorrection(video.currentTime, message.time, DRIFT_THRESHOLD_SECONDS);
      if (correctedTime !== null) {
        echoSuppressor.markApplied('seek');
        safeSeek(video, correctedTime);
      }
      if (message.paused && !video.paused) {
        suppressPlayUntil = Date.now() + 1200;
        video.pause();
      } else if (!message.paused && video.paused) {
        suppressPlayUntil = 0;
        safePlay(video);
      }
    } else if (message.type === 'reaction') {
      overlay.showReactionBurst(message.emoji);
    } else if (message.type === 'chat') {
      overlay.appendChatMessage(message.text, false);
    } else if (message.type === 'presence') {
      overlay.setPresenceCount(message.count);
      if (video) {
        send({ type: 'sync-state', time: video.currentTime, paused: video.paused });
      }
    }
  }

  function startHeartbeat() {
    heartbeatTimer = setInterval(() => {
      if (!video) {
        video = findVideo();
      }
      if (!video) return;
      send({ type: 'heartbeat', time: video.currentTime, paused: video.paused });
    }, HEARTBEAT_INTERVAL_MS);
  }

  function initVideoPolling() {
    pollTimer = setInterval(() => {
      const currentVideo = findVideo();
      if (currentVideo) {
        if (currentVideo !== video) {
          video = currentVideo;
          attachVideoListeners(video);
        } else if (pendingSync) {
          applyPendingSync(video);
        }
      }
    }, 1000);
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

  // Mount the overlay BEFORE wiring up the message listener so an early
  // presence broadcast (which can arrive the instant we connect) is not lost
  // to a null overlay and then overwritten by the default "1 Watching".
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

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'remote-message') {
      applyRemoteAction(message.payload);
    } else if (message.type === 'connection-status') {
      overlay.setConnectionStatus(message.status);
      if (message.status === 'connected' && video) {
        send({ type: 'sync-state', time: video.currentTime, paused: video.paused });
      }
    }
  });

  waitForVideo((videoEl) => {
    video = videoEl;
    attachVideoListeners(video);
  });

  startHeartbeat();
  initVideoPolling();

  const params = new URLSearchParams(window.location.search);
  const partyParam = params.get('party') || params.get('room');
  const hostParam = params.get('host');

  if (partyParam) {
    sessionParty = partyParam;
    if (hostParam) sessionHost = hostParam;
    const targetHost = hostParam || 'localhost:8787';
    runtimeSendMessage({ type: 'connect', host: targetHost, room: partyParam });
  } else {
    runtimeSendMessage({ type: 'ensure-connected' });
  }
})();
