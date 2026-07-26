export function createRoomManager() {
  const rooms = new Map();
  const roomStates = new Map();

  function join(roomId, socket) {
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Set());
    }
    rooms.get(roomId).add(socket);
  }

  function leave(roomId, socket) {
    const members = rooms.get(roomId);
    if (!members) return;
    members.delete(socket);
    if (members.size === 0) {
      rooms.delete(roomId);
      roomStates.delete(roomId);
    }
  }

  function setRoomState(roomId, state) {
    const existing = roomStates.get(roomId) || {};
    roomStates.set(roomId, { ...existing, ...state });
  }

  function getRoomState(roomId) {
    return roomStates.get(roomId) || null;
  }

  function broadcast(roomId, message, senderSocket) {
    const members = rooms.get(roomId);
    if (!members) return;
    for (const member of members) {
      if (member !== senderSocket) {
        member.send(message);
      }
    }
  }

  function broadcastAll(roomId, message) {
    const members = rooms.get(roomId);
    if (!members) return;
    for (const member of members) {
      member.send(message);
    }
  }

  function roomSize(roomId) {
    return rooms.get(roomId)?.size ?? 0;
  }

  return { join, leave, broadcast, broadcastAll, roomSize, setRoomState, getRoomState };
}
