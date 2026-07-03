export const MESSAGE_TYPES = ['play', 'pause', 'seek', 'reaction', 'chat', 'heartbeat'];

export function isValidMessage(msg) {
  if (!msg || typeof msg !== 'object' || !MESSAGE_TYPES.includes(msg.type)) {
    return false;
  }
  switch (msg.type) {
    case 'play':
    case 'pause':
    case 'seek':
      return typeof msg.time === 'number';
    case 'reaction':
      return typeof msg.emoji === 'string' && msg.emoji.length > 0;
    case 'chat':
      return typeof msg.text === 'string' && msg.text.length > 0;
    case 'heartbeat':
      return typeof msg.time === 'number' && typeof msg.paused === 'boolean';
    default:
      return false;
  }
}

export function encodeMessage(msg) {
  if (!isValidMessage(msg)) {
    throw new Error(`Invalid message: ${JSON.stringify(msg)}`);
  }
  return JSON.stringify(msg);
}

export function decodeMessage(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Malformed JSON: ${raw}`);
  }
  if (!isValidMessage(parsed)) {
    throw new Error(`Invalid message shape: ${raw}`);
  }
  return parsed;
}
