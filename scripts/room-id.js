export function generateRoomId() {
  const charset = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 8 }, () => charset[Math.floor(Math.random() * charset.length)]).join('');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(generateRoomId());
}
