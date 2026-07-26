document.addEventListener('DOMContentLoaded', async () => {
  const noPartyView = document.getElementById('noPartyView');
  const activePartyView = document.getElementById('activePartyView');
  const statusPill = document.getElementById('statusPill');
  const statusText = document.getElementById('statusText');
  const partyCodeDisplay = document.getElementById('partyCodeDisplay');

  const startPartyBtn = document.getElementById('startPartyBtn');
  const joinInput = document.getElementById('joinInput');
  const joinPartyBtn = document.getElementById('joinPartyBtn');
  const copyLinkBtn = document.getElementById('copyLinkBtn');
  const leavePartyBtn = document.getElementById('leavePartyBtn');

  const settingsToggle = document.getElementById('settingsToggle');
  const settingsPanel = document.getElementById('settingsPanel');
  const serverHostInput = document.getElementById('serverHostInput');
  const saveServerBtn = document.getElementById('saveServerBtn');

  const { room, host = 'localhost:8787' } = await chrome.storage.local.get(['room', 'host']);
  serverHostInput.value = host;

  function updateState(currentRoom) {
    if (currentRoom) {
      noPartyView.style.display = 'none';
      activePartyView.style.display = 'block';
      partyCodeDisplay.textContent = currentRoom;
      statusPill.className = 'status-pill active';
      statusText.textContent = 'Active';
    } else {
      noPartyView.style.display = 'block';
      activePartyView.style.display = 'none';
      statusPill.className = 'status-pill';
      statusText.textContent = 'Offline';
    }
  }

  updateState(room);

  function generateRoomCode() {
    return Math.random().toString(36).substring(2, 8);
  }

  const isPublicTunnel = (host) => /(?:loca\.lt|trycloudflare\.com)/i.test(host);

  // Build the correct invite link for a room/host. When the host is a public
  // tunnel we hand out the tunnel /join link (routed through join-page-script);
  // for local/LAN testing we fall back to a direct JioHotstar link.
  function buildInviteUrl(room, host) {
    return isPublicTunnel(host)
      ? `https://${host}/join?room=${encodeURIComponent(room)}`
      : `https://www.hotstar.com/in?party=${encodeURIComponent(room)}&host=${encodeURIComponent(host)}`;
  }

  // Adopt the live tunnel session registered by start-watch-party.command, so
  // the host's browser joins the SAME room the guest link points at and the
  // invite link uses the public host instead of localhost.
  async function fetchTunnelSession() {
    try {
      const res = await fetch('http://localhost:8787/session');
      if (!res.ok) return null;
      const s = await res.json();
      return s && s.room && s.host ? s : null;
    } catch {
      return null;
    }
  }

  startPartyBtn.addEventListener('click', async () => {
    const tunnel = await fetchTunnelSession();
    const newRoom = tunnel ? tunnel.room : generateRoomCode();
    const currentHost = tunnel ? tunnel.host : (serverHostInput.value.trim() || 'localhost:8787');
    const inviteUrl = buildInviteUrl(newRoom, currentHost);

    await chrome.storage.local.set({ room: newRoom, host: currentHost, inviteUrl });

    chrome.runtime.sendMessage({ type: 'connect', host: currentHost, room: newRoom }, () => {
      updateState(newRoom);

      // Copy invite link to clipboard
      navigator.clipboard.writeText(inviteUrl);
      copyLinkBtn.textContent = 'Copied Link! 📋';
      setTimeout(() => { copyLinkBtn.textContent = '📋 Copy Invite Link'; }, 3000);
    });
  });

  joinPartyBtn.addEventListener('click', async () => {
    const rawVal = joinInput.value.trim();
    if (!rawVal) return;

    let targetRoom = rawVal;
    let targetHost = serverHostInput.value.trim() || 'localhost:8787';

    // Parse URL if full link was pasted
    if (rawVal.includes('party=') || rawVal.includes('room=')) {
      try {
        const parsed = new URL(rawVal);
        targetRoom = parsed.searchParams.get('party') || parsed.searchParams.get('room') || targetRoom;
        if (parsed.searchParams.get('host')) {
          targetHost = parsed.searchParams.get('host');
        }
      } catch (e) {
        // Not a URL, use raw string as room code
      }
    }

    await chrome.storage.local.set({ room: targetRoom, host: targetHost });

    chrome.runtime.sendMessage({ type: 'connect', host: targetHost, room: targetRoom }, () => {
      updateState(targetRoom);
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
          const targetUrl = `https://www.jiohotstar.com/?party=${targetRoom}&host=${encodeURIComponent(targetHost)}`;
          chrome.tabs.update(tabs[0].id, { url: targetUrl });
        }
      });
    });
  });

  copyLinkBtn.addEventListener('click', async () => {
    const { room: activeRoom, host: activeHost = 'localhost:8787', inviteUrl: storedInvite } =
      await chrome.storage.local.get(['room', 'host', 'inviteUrl']);
    if (!activeRoom) return;

    const inviteUrl = storedInvite || buildInviteUrl(activeRoom, activeHost);
    navigator.clipboard.writeText(inviteUrl);
    copyLinkBtn.textContent = 'Copied Link! 📋';
    setTimeout(() => { copyLinkBtn.textContent = '📋 Copy Invite Link'; }, 2000);
  });

  leavePartyBtn.addEventListener('click', async () => {
    await chrome.storage.local.remove(['room', 'host', 'inviteUrl']);
    chrome.runtime.sendMessage({ type: 'disconnect' });
    updateState(null);
  });

  settingsToggle.addEventListener('click', () => {
    settingsPanel.classList.toggle('open');
  });

  saveServerBtn.addEventListener('click', async () => {
    const newHost = serverHostInput.value.trim() || 'localhost:8787';
    await chrome.storage.local.set({ host: newHost });
    saveServerBtn.textContent = 'Saved!';
    setTimeout(() => { saveServerBtn.textContent = 'Save'; }, 2000);
  });
});
