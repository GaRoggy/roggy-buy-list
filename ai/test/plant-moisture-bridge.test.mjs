import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { config } from '../bridge/config.mjs';
import { createBridge } from '../bridge/server.mjs';

const owner = '00000000-0000-4000-8000-000000000001';
const origin = 'https://garoggy.github.io';
const result = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });

async function fixture(t, { upstreamError = false } = {}) {
  const cfg = { ...config({
    SUPABASE_URL: 'https://fixture.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_fixture_only',
    OLLAMA_ALLOWED_USER_ID: owner,
    OLLAMA_ALLOWED_ORIGINS: origin,
    SMART_HOME_BASE_URL: 'http://127.0.0.1:8776',
  }) };
  const forwarded = [];
  const fetcher = async (url, options = {}) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/auth/v1/user') {
      return options.headers?.Authorization === 'Bearer fixture-owner'
        ? result({ id: owner }) : new Response('', { status: 401 });
    }
    if (parsed.pathname === '/api/plants/moisture') {
      forwarded.push({ pathname: parsed.pathname, authorization: options.headers?.Authorization });
      return upstreamError
        ? new Response(JSON.stringify({ error: 'plant_telemetry_unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } })
        : result({ success: true, sensors: [], environment: null });
    }
    throw new Error(`Unexpected fixture request: ${parsed.pathname}`);
  };
  const server = createBridge(cfg, { fetcher, logger: () => {} });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  cfg.hosts.add(new URL(url).host);
  t.after(() => { server.stop(); server.closeAllConnections(); });
  const request = (path, { method = 'GET', token = 'fixture-owner' } = {}) => fetch(url + path, {
    method,
    headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
    ...(method === 'POST' ? { body: '{}' } : {}),
  });
  return { request, forwarded };
}

test('plant moisture route forwards the exact owner-gated GET path', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/smart-home/api/plants/moisture', { token: '' })).status, 401);
  assert.equal((await f.request('/smart-home/api/plants/moisture?limit=1')).status, 400);
  assert.equal((await f.request('/smart-home/api/plants/moisture', { method: 'POST' })).status, 405);
  const response = await f.request('/smart-home/api/plants/moisture');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, sensors: [], environment: null });
  assert.deepEqual(f.forwarded, [{ pathname: '/api/plants/moisture', authorization: 'Bearer fixture-owner' }]);
});

test('plant moisture route preserves backend failures', async t => {
  const f = await fixture(t, { upstreamError: true });
  const response = await f.request('/smart-home/api/plants/moisture');
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'plant_telemetry_unavailable');
});
