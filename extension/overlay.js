const EMOJIS = ['❤️', '😂', '😮', '👏', '😢', '🔥'];

export function mountOverlay({ onReaction, onChatSubmit }) {
  const root = document.createElement('div');
  root.id = 'watch-party-overlay';
  root.innerHTML = `
    <div id="wp-presence-pill">
      <div class="wp-presence-dot"></div>
      <div id="wp-presence-avatars" class="wp-avatar-group"></div>
      <span id="wp-presence-count">1 Watching</span>
    </div>

    <button id="wp-toggle-tab" aria-label="Toggle Watch Party panel">💬</button>

    <div id="wp-panel" class="wp-hidden">
      <div id="wp-status">Connecting…</div>
      <div id="wp-emojis"></div>
      <div id="wp-chat-history"></div>
      <form id="wp-chat-form">
        <input id="wp-chat-input" type="text" placeholder="Say something…" autocomplete="off" />
      </form>
    </div>

    <div id="wp-burst-layer"></div>
  `;
  document.body.appendChild(root);

  const presencePill = root.querySelector('#wp-presence-pill');
  const presenceAvatars = root.querySelector('#wp-presence-avatars');
  const presenceCount = root.querySelector('#wp-presence-count');

  const panel = root.querySelector('#wp-panel');
  const toggleTab = root.querySelector('#wp-toggle-tab');
  const statusEl = root.querySelector('#wp-status');
  const emojiContainer = root.querySelector('#wp-emojis');
  const chatHistory = root.querySelector('#wp-chat-history');
  const chatForm = root.querySelector('#wp-chat-form');
  const chatInput = root.querySelector('#wp-chat-input');
  const burstLayer = root.querySelector('#wp-burst-layer');

  // Auto-hide presence pill on cursor inactivity (3 seconds)
  let idleTimer = null;
  function showPresenceBriefly() {
    presencePill.classList.add('wp-presence-visible');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!presencePill.matches(':hover')) {
        presencePill.classList.remove('wp-presence-visible');
      }
    }, 3000);
  }

  window.addEventListener('mousemove', showPresenceBriefly, { passive: true });
  presencePill.addEventListener('mouseenter', () => {
    presencePill.classList.add('wp-presence-visible');
    clearTimeout(idleTimer);
  });
  presencePill.addEventListener('mouseleave', showPresenceBriefly);

  toggleTab.addEventListener('click', () => {
    panel.classList.toggle('wp-hidden');
  });

  for (const emoji of EMOJIS) {
    const button = document.createElement('button');
    button.className = 'wp-emoji-button';
    button.textContent = emoji;
    button.addEventListener('click', () => onReaction(emoji));
    emojiContainer.appendChild(button);
  }

  chatForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;
    onChatSubmit(text);
    chatInput.value = '';
  });

  function showReactionBurst(emoji) {
    const span = document.createElement('span');
    span.className = 'wp-burst';
    span.textContent = emoji;
    span.style.left = `${40 + Math.random() * 20}%`;
    burstLayer.appendChild(span);
    setTimeout(() => span.remove(), 2000);
  }

  function appendChatMessage(text, fromSelf) {
    const line = document.createElement('div');
    line.className = fromSelf ? 'wp-chat-line wp-chat-self' : 'wp-chat-line wp-chat-remote';
    line.textContent = text;
    chatHistory.appendChild(line);
    chatHistory.scrollTop = chatHistory.scrollHeight;

    const toast = document.createElement('div');
    toast.className = 'wp-chat-toast';
    toast.textContent = text;
    burstLayer.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
  }

  function setConnectionStatus(status) {
    const labels = {
      connected: 'Connected',
      reconnecting: 'Reconnecting…',
      ended: 'Party ended',
    };
    statusEl.textContent = labels[status] || status;
  }

  function setPresenceCount(count) {
    const safeCount = Math.max(1, count || 1);
    presenceCount.textContent = `${safeCount} ${safeCount === 1 ? 'Watching' : 'In Stream'}`;

    // Render avatar icons for multiple users
    presenceAvatars.innerHTML = '';
    for (let i = 0; i < safeCount; i++) {
      const avatar = document.createElement('div');
      avatar.className = `wp-avatar wp-avatar-${i % 5}`;
      avatar.textContent = i === 0 ? 'P1' : `P${i + 1}`;
      avatar.title = i === 0 ? 'User 1' : `User ${i + 1}`;
      presenceAvatars.appendChild(avatar);
    }

    showPresenceBriefly();
  }

  // Initialize with 1 default watching user
  setPresenceCount(1);

  return { showReactionBurst, appendChatMessage, setConnectionStatus, setPresenceCount };
}
