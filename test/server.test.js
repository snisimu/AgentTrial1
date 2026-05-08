import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { createApp } from '../server.js';

let server;
let baseUrl;
let tmpFile;

async function request(method, pathname, body) {
  const url = new URL(pathname, baseUrl);
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const r = await fetch(url, init);
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { status: r.status, body: json, raw: text };
}

before(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'agentlog-'));
  tmpFile = path.join(dir, 'logs.json');
  const { app } = createApp({ dataFile: tmpFile });
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { await fs.rm(path.dirname(tmpFile), { recursive: true, force: true }); } catch {}
});

beforeEach(async () => {
  await fs.writeFile(tmpFile, '[]', 'utf8');
  // Reset module cache state by hitting list once (forces store reload from empty file).
  // The store caches in memory; recreate by re-importing would be complex, so rely on
  // the fact that the server keeps a single store instance and the JSON file dictates
  // truth on first load. To make tests robust, we always create a fresh isolated test
  // app per test file — and operate on a clean slate by deleting all created logs.
  const { body: existing } = await request('GET', '/api/logs');
  for (const log of existing || []) {
    await request('DELETE', `/api/logs/${log.id}`);
  }
});

test('GET /api/health returns ok', async () => {
  const { status, body } = await request('GET', '/api/health');
  assert.equal(status, 200);
  assert.deepEqual(body, { ok: true });
});

test('GET /api/logs returns empty list initially', async () => {
  const { status, body } = await request('GET', '/api/logs');
  assert.equal(status, 200);
  assert.deepEqual(body, []);
});

test('POST /api/logs creates a log', async () => {
  const { status, body } = await request('POST', '/api/logs', {
    title: 'Test refactor',
    prompt: '# Prompt\nDo a thing',
    agent: 'claude-opus-4-7',
    result: 'It worked',
    status: 'success',
    tags: ['refactor', 'ui'],
  });
  assert.equal(status, 201);
  assert.ok(body.id);
  assert.equal(body.title, 'Test refactor');
  assert.equal(body.status, 'success');
  assert.deepEqual(body.tags, ['refactor', 'ui']);
  assert.ok(body.createdAt);
});

test('POST rejects missing title', async () => {
  const { status, body } = await request('POST', '/api/logs', {
    status: 'success',
  });
  assert.equal(status, 400);
  assert.ok(body.errors.some((e) => e.includes('title')));
});

test('POST rejects invalid status', async () => {
  const { status, body } = await request('POST', '/api/logs', {
    title: 'X',
    status: 'bogus',
  });
  assert.equal(status, 400);
  assert.ok(body.errors.some((e) => e.includes('status')));
});

test('PUT updates a log', async () => {
  const { body: created } = await request('POST', '/api/logs', {
    title: 'Original',
    status: 'investigating',
  });
  const { status, body } = await request('PUT', `/api/logs/${created.id}`, {
    title: 'Updated',
    status: 'success',
  });
  assert.equal(status, 200);
  assert.equal(body.title, 'Updated');
  assert.equal(body.status, 'success');
  assert.equal(body.id, created.id);
});

test('DELETE removes a log', async () => {
  const { body: created } = await request('POST', '/api/logs', {
    title: 'To delete',
    status: 'failed',
  });
  const { status } = await request('DELETE', `/api/logs/${created.id}`);
  assert.equal(status, 204);
  const { body: list } = await request('GET', '/api/logs');
  assert.equal(list.find((l) => l.id === created.id), undefined);
});

test('Filtering by tag and keyword and status works', async () => {
  await request('POST', '/api/logs', {
    title: 'Alpha refactor',
    status: 'success',
    tags: ['refactor'],
    prompt: 'rename foo to bar',
  });
  await request('POST', '/api/logs', {
    title: 'Beta bug',
    status: 'failed',
    tags: ['bug'],
    prompt: 'investigate panic',
  });
  await request('POST', '/api/logs', {
    title: 'Gamma refactor',
    status: 'partial',
    tags: ['refactor', 'ui'],
    result: 'partial completion',
  });

  const { body: byTag } = await request('GET', '/api/logs?tag=refactor');
  assert.equal(byTag.length, 2);

  const { body: byQuery } = await request('GET', '/api/logs?q=panic');
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0].title, 'Beta bug');

  const { body: byStatus } = await request('GET', '/api/logs?status=success');
  assert.equal(byStatus.length, 1);
  assert.equal(byStatus[0].title, 'Alpha refactor');

  const { body: combined } = await request('GET', '/api/logs?tag=refactor&q=Gamma');
  assert.equal(combined.length, 1);
  assert.equal(combined[0].title, 'Gamma refactor');
});

test('GET /api/tags returns sorted unique tags', async () => {
  await request('POST', '/api/logs', { title: 'A', status: 'success', tags: ['z', 'a'] });
  await request('POST', '/api/logs', { title: 'B', status: 'success', tags: ['m', 'a'] });
  const { body } = await request('GET', '/api/tags');
  assert.deepEqual(body, ['a', 'm', 'z']);
});

test('GET unknown id returns 404', async () => {
  const { status } = await request('GET', '/api/logs/nope');
  assert.equal(status, 404);
});
