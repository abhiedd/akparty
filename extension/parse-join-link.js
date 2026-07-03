export function parseJoinLink(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Not a valid URL: ${url}`);
  }
  const room = parsed.searchParams.get('room');
  if (!room) {
    throw new Error(`Join link is missing a room parameter: ${url}`);
  }
  return { host: parsed.host, room };
}
