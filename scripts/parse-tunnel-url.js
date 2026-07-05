import { readFileSync } from 'node:fs';

export function parseTunnelUrl(output) {
  const match = output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!match) {
    throw new Error('No trycloudflare.com URL found in cloudflared output');
  }
  return match[0];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const output = readFileSync(process.argv[2], 'utf8');
  console.log(parseTunnelUrl(output));
}
