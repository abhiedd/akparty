import { encodeMessage, decodeMessage } from './protocol.js';

const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];
const MAX_RECONNECT_ATTEMPTS = RECONNECT_DELAYS_MS.length;

let socket = null;
let reconnectAttempts = 0;
let currentRoom = null;
let currentHost = null;
// Cache the latest room state so a page that re-initializes (e.g. after the site
// strips our query param on an in-app redirect, or a tab reload) can be
// re-synced immediately without waiting for the host's next heartbeat.
let lastSyncState = null;
let lastPresence = null;

async function storeSession(room, host) {
  await chrome.storage.local.set({ room, host });
}

async function clearStoredSession() {
  await chrome.storage.local.remove(['room', 'host']);
}

function broadcastToJioHotstarTabs(message) {
  chrome.tabs.query({ url: ['https://*.jiohotstar.com/*', 'https://*.hotstar.com/*'] }, (tabs) => {
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, message).catch(() => {});
    }
  });
}

function connect(host, room) {
  // Joining a different room invalidates any cached state from the previous one.
  if (room !== currentRoom) {
    lastSyncState = null;
    lastPresence = null;
  }
  if (socket) {
    socket.close();
  }
  reconnectAttempts = 0;
  
  const cleanHost = host.replace(/^(wss?|https?):\/\//, '').replace(/\/.*$/, '');
  currentHost = cleanHost;
  currentRoom = room;
  storeSession(room, cleanHost);

  const isLocal = cleanHost.startsWith('localhost') ||
                  cleanHost.startsWith('127.0.0.1') ||
                  cleanHost.includes(':8787') ||
                  /^192\.168\./.test(cleanHost) ||
                  /^10\./.test(cleanHost) ||
                  /^172\.(1[6-9]|2[0-9]|3[01])\./.test(cleanHost);

  const protocol = isLocal ? 'ws' : 'wss';
  const thisSocket = new WebSocket(`${protocol}://${cleanHost}/ws?room=${encodeURIComponent(room)}`);
  socket = thisSocket;

  // Guard: ignore events from a socket superseded by a newer connect() call.
  thisSocket.addEventListener('open', () => {
    if (socket !== thisSocket) return;
    reconnectAttempts = 0;
    broadcastToJioHotstarTabs({ type: 'connection-status', status: 'connected' });
  });

  thisSocket.addEventListener('message', (event) => {
    if (socket !== thisSocket) return;
    const payload = decodeMessage(event.data);
    if (payload.type === 'sync-state' || payload.type === 'heartbeat') {
      lastSyncState = payload;
    } else if (payload.type === 'presence') {
      lastPresence = payload;
    }
    broadcastToJioHotstarTabs({ type: 'remote-message', payload });
  });

  thisSocket.addEventListener('close', () => {
    if (socket !== thisSocket) return;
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

  thisSocket.addEventListener('error', () => {
    thisSocket.close();
  });
}

async function ensureConnected() {
  if (socket && socket.readyState === WebSocket.OPEN) {
    broadcastToJioHotstarTabs({ type: 'connection-status', status: 'connected' });
    // Re-sync a freshly loaded/reloaded tab from cached room state and presence.
    if (lastPresence) broadcastToJioHotstarTabs({ type: 'remote-message', payload: lastPresence });
    if (lastSyncState) broadcastToJioHotstarTabs({ type: 'remote-message', payload: lastSyncState });
    return;
  }
  const { room, host } = await chrome.storage.local.get(['room', 'host']);
  if (room && host) {
    connect(host, room);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'connect') {
    const cleanHost = message.host.replace(/^(wss?|https?):\/\//, '').replace(/\/.*$/, '');
    if (
      socket &&
      socket.readyState === WebSocket.OPEN &&
      currentRoom === message.room &&
      currentHost === cleanHost
    ) {
      // Already connected to this exact party (e.g. the guest's page reloaded
      // after the redirect). Re-sync the tab from cache instead of reconnecting,
      // which would churn the socket and momentarily drop the presence count.
      broadcastToJioHotstarTabs({ type: 'connection-status', status: 'connected' });
      if (lastPresence) broadcastToJioHotstarTabs({ type: 'remote-message', payload: lastPresence });
      if (lastSyncState) broadcastToJioHotstarTabs({ type: 'remote-message', payload: lastSyncState });
    } else {
      connect(message.host, message.room);
    }
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'disconnect') {
    if (socket) {
      socket.close();
      socket = null;
    }
    clearStoredSession();
    broadcastToJioHotstarTabs({ type: 'connection-status', status: 'ended' });
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'ensure-connected') {
    ensureConnected();
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'send') {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(encodeMessage(message.payload));
    } else if (!socket) {
      ensureConnected();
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
