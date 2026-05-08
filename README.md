# Agent Experiment Log

A small local web app for tracking AI coding agent experiments (prompts, outputs,
status, tags). Useful when you want to compare prompts/agents/results without
spinning up a database or external service.

## Features

- Create / edit / delete experiment logs
- Each log has: `title`, `prompt`, `agent`, `result`, `status`, `tags`, `createdAt`
- `status` is one of `success`, `failed`, `partial`, `investigating`
- Keyword search (across title, prompt, result, agent)
- Tag and status filters
- Markdown rendering for `prompt` and `result` (GFM, fenced code, tables)
- Local persistence to a JSON file (no external DB)

## Requirements

- Node.js 20 or newer (uses `node --test`, ESM, `crypto.randomUUID`)

## Setup

```bash
npm install
npm start
```

Then open [http://localhost:3000](http://localhost:3000).

Override the port with `PORT=4000 npm start`.

For development with auto-reload on server changes:

```bash
npm run dev
```

## Usage

1. Click **+ New log** in the top-right.
2. Fill in title, agent name, status, optional comma-separated tags, prompt and
   result (Markdown).
3. Save. The new log appears in the left sidebar.
4. Click any log to view its rendered Markdown. Use **Edit** or **Delete** in
   the detail header.
5. Use the search box and the tag / status dropdowns to filter the list.

## Data storage

Logs are stored in `data/logs.json` relative to the project root. The file is
created on first write and is **gitignored**. Back it up like any other JSON
file. To reset, stop the server and delete `data/logs.json`.

Writes are serialized through a single in-process queue and use atomic
write-then-rename, so concurrent requests can't corrupt the file.

## Testing

```bash
npm test
```

Tests use Node's built-in test runner (`node --test`) and exercise the HTTP API
against a fresh in-memory server with an isolated tempfile data store.

## Design decisions

- **Vanilla frontend, no build step.** The UI is a single static HTML + JS +
  CSS bundle. No bundler, no framework, no transpilation — that keeps setup to
  `npm install && npm start` and makes future maintenance trivial.
- **Single Express server.** Chosen over Node's raw `http` module because
  Express gives us static-file serving and JSON parsing for free in ~30 lines
  saved. It's also the most familiar option for casual contributors.
- **JSON file for persistence** instead of SQLite or similar. A logbook with
  hundreds of entries is well within JSON-file territory, and it means no
  native module / build-toolchain headaches and trivial backup (`cp logs.json`).
  If the file grows past a few thousand entries, swap to better-sqlite3.
- **`marked` served from `node_modules` at `/vendor/marked.js`** (no CDN). Keeps
  the app fully usable offline after `npm install`, and avoids supply-chain
  surprises from a third-party CDN.
- **Server-side filtering.** Search, tag, and status filters all happen on the
  server (`/api/logs?q=&tag=&status=`). The dataset is small enough that
  in-memory filtering on each request is fine, and it keeps the client simple.
- **No auth, no remote sync.** This is deliberately a local single-user tool.
  Don't expose it to a public network.

## Project layout

```
server.js              Express app + REST API + JSON store
public/
  index.html           UI shell (sidebar + detail + dialog)
  app.js               Vanilla JS frontend (CRUD, filtering, rendering)
  styles.css           Styles
test/
  server.test.js       Node --test API tests
data/                  Created at runtime, holds logs.json (gitignored)
```

## API

| Method | Path                | Body / Query                          | Returns          |
| ------ | ------------------- | ------------------------------------- | ---------------- |
| GET    | `/api/health`       |                                       | `{ ok: true }`   |
| GET    | `/api/logs`         | `?q=&tag=&status=`                    | `Log[]`          |
| GET    | `/api/logs/:id`     |                                       | `Log` or 404     |
| POST   | `/api/logs`         | `{ title, status, prompt?, agent?, result?, tags? }` | `Log` (201) |
| PUT    | `/api/logs/:id`     | partial of the above                  | `Log` or 404     |
| DELETE | `/api/logs/:id`     |                                       | 204 or 404       |
| GET    | `/api/tags`         |                                       | `string[]`       |

Validation errors return `400 { errors: string[] }`.
