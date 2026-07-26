import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTunnelUrl } from './parse-tunnel-url.js';

const SAMPLE_OUTPUT = `
2024-01-01T00:00:00Z INF Thank you for trying Cloudflare Tunnel!
2024-01-01T00:00:00Z INF +--------------------------------------------------------------------------------------------+
2024-01-01T00:00:00Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2024-01-01T00:00:00Z INF |  https://random-words-1234.trycloudflare.com                                                |
2024-01-01T00:00:00Z INF +--------------------------------------------------------------------------------------------+
`;

test('extracts the trycloudflare.com URL from cloudflared output', () => {
  assert.equal(parseTunnelUrl(SAMPLE_OUTPUT), 'https://random-words-1234.trycloudflare.com');
});

test('extracts the loca.lt URL from localtunnel output', () => {
  assert.equal(parseTunnelUrl('your url is: https://my-cool-tunnel.loca.lt'), 'https://my-cool-tunnel.loca.lt');
});

test('throws when no URL is present in the output', () => {
  assert.throws(() => parseTunnelUrl('no url here'), /No tunnel URL found/);
});
