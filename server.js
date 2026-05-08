import express from 'express';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const VALID_STATUSES = ['success', 'failed', 'partial', 'investigating'];

function makeStore(dataFile) {
  let cache = null;
  let writeChain = Promise.resolve();

  async function load() {
    if (cache) return cache;
    try {
      const raw = await fs.readFile(dataFile, 'utf8');
      const parsed = JSON.parse(raw);
      cache = Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      if (err.code === 'ENOENT') {
        cache = [];
        await fs.mkdir(path.dirname(dataFile), { recursive: true });
        await fs.writeFile(dataFile, '[]', 'utf8');
      } else {
        throw err;
      }
    }
    return cache;
  }

  async function persist() {
    const tmp = `${dataFile}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(cache, null, 2), 'utf8');
    await fs.rename(tmp, dataFile);
  }

  function enqueueWrite() {
    writeChain = writeChain.then(persist).catch((err) => {
      console.error('persist failed:', err);
    });
    return writeChain;
  }

  return {
    async list() {
      return [...(await load())];
    },
    async get(id) {
      const all = await load();
      return all.find((l) => l.id === id) || null;
    },
    async create(data) {
      const all = await load();
      const log = {
        id: crypto.randomUUID(),
        title: data.title,
        prompt: data.prompt ?? '',
        agent: data.agent ?? '',
        result: data.result ?? '',
        status: data.status,
        tags: Array.isArray(data.tags) ? data.tags : [],
        createdAt: new Date().toISOString(),
      };
      all.unshift(log);
      await enqueueWrite();
      return log;
    },
    async update(id, patch) {
      const all = await load();
      const idx = all.findIndex((l) => l.id === id);
      if (idx === -1) return null;
      const current = all[idx];
      const next = {
        ...current,
        ...('title' in patch ? { title: patch.title } : {}),
        ...('prompt' in patch ? { prompt: patch.prompt } : {}),
        ...('agent' in patch ? { agent: patch.agent } : {}),
        ...('result' in patch ? { result: patch.result } : {}),
        ...('status' in patch ? { status: patch.status } : {}),
        ...('tags' in patch ? { tags: Array.isArray(patch.tags) ? patch.tags : [] } : {}),
      };
      all[idx] = next;
      await enqueueWrite();
      return next;
    },
    async remove(id) {
      const all = await load();
      const idx = all.findIndex((l) => l.id === id);
      if (idx === -1) return false;
      all.splice(idx, 1);
      await enqueueWrite();
      return true;
    },
    _resetForTests() {
      cache = [];
      return enqueueWrite();
    },
  };
}

function validateInput(body, { partial = false } = {}) {
  const errors = [];
  if (!partial || 'title' in body) {
    if (typeof body.title !== 'string' || body.title.trim() === '') {
      errors.push('title is required');
    }
  }
  if (!partial || 'status' in body) {
    if (!VALID_STATUSES.includes(body.status)) {
      errors.push(`status must be one of: ${VALID_STATUSES.join(', ')}`);
    }
  }
  for (const field of ['prompt', 'agent', 'result']) {
    if (field in body && body[field] != null && typeof body[field] !== 'string') {
      errors.push(`${field} must be a string`);
    }
  }
  if ('tags' in body && body.tags != null) {
    if (!Array.isArray(body.tags) || body.tags.some((t) => typeof t !== 'string')) {
      errors.push('tags must be an array of strings');
    }
  }
  return errors;
}

function matchesQuery(log, q) {
  if (!q) return true;
  const needle = q.toLowerCase();
  return (
    (log.title || '').toLowerCase().includes(needle) ||
    (log.prompt || '').toLowerCase().includes(needle) ||
    (log.result || '').toLowerCase().includes(needle) ||
    (log.agent || '').toLowerCase().includes(needle)
  );
}

function matchesTag(log, tag) {
  if (!tag) return true;
  return Array.isArray(log.tags) && log.tags.includes(tag);
}

function matchesStatus(log, status) {
  if (!status) return true;
  return log.status === status;
}

export function createApp({ dataFile } = {}) {
  const file = dataFile || path.join(__dirname, 'data', 'logs.json');
  const store = makeStore(file);

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(path.join(__dirname, 'public')));
  app.use('/vendor/marked.js', express.static(path.join(__dirname, 'node_modules', 'marked', 'lib', 'marked.umd.js')));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.get('/api/logs', async (req, res, next) => {
    try {
      const all = await store.list();
      const { q, tag, status } = req.query;
      const filtered = all.filter(
        (log) => matchesQuery(log, q) && matchesTag(log, tag) && matchesStatus(log, status),
      );
      res.json(filtered);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/tags', async (_req, res, next) => {
    try {
      const all = await store.list();
      const tagSet = new Set();
      for (const log of all) for (const t of log.tags || []) tagSet.add(t);
      res.json([...tagSet].sort());
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/logs/:id', async (req, res, next) => {
    try {
      const log = await store.get(req.params.id);
      if (!log) return res.status(404).json({ error: 'not found' });
      res.json(log);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/logs', async (req, res, next) => {
    try {
      const errors = validateInput(req.body || {});
      if (errors.length) return res.status(400).json({ errors });
      const log = await store.create(req.body);
      res.status(201).json(log);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/logs/:id', async (req, res, next) => {
    try {
      const errors = validateInput(req.body || {}, { partial: true });
      if (errors.length) return res.status(400).json({ errors });
      const log = await store.update(req.params.id, req.body || {});
      if (!log) return res.status(404).json({ error: 'not found' });
      res.json(log);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/logs/:id', async (req, res, next) => {
    try {
      const ok = await store.remove(req.params.id);
      if (!ok) return res.status(404).json({ error: 'not found' });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'internal_error' });
  });

  return { app, store };
}

const isMain = import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const { app } = createApp();
  app.listen(port, () => {
    console.log(`agent-experiment-log running on http://localhost:${port}`);
  });
}
