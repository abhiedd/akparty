import { encodeMessage, decodeMessage } from './protocol.js';

const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];
const MAX_RECONNECT_ATTEMPTS = RECONNECT_DELAYS_MS.length;

let socket = null;
let reconnectAttempts = 0;
let currentRoom = null;
let currentHost = null;

async function storeSession(room, host) {
  await chrome.storage.local.set({ room, host });
}

async function clearStoredSession() {
  await chrome.storage.local.remove(['room', 'host']);
}

function broadcastToJioHotstarTabs(message) {
  chrome.tabs.query({ url: 'https://*.jiohotstar.com/*' }, (tabs) => {
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, message).catch(() => {});
    }
  });
}

function connect(host, room) {
  if (socket) {
    socket.close();
  }
  reconnectAttempts = 0;
  currentHost = host;
  currentRoom = room;
  storeSession(room, host);

  const thisSocket = new WebSocket(`wss://${host}/ws?room=${encodeURIComponent(room)}`);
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
  if (socket) return;
  const { room, host } = await chrome.storage.local.get(['room', 'host']);
  if (room && host) {
    connect(host, room);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'connect') {
    connect(message.host, message.room);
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
