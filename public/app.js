const api = {
  async list(params = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    const url = '/api/logs' + (qs.toString() ? `?${qs}` : '');
    const r = await fetch(url);
    if (!r.ok) throw new Error('list failed');
    return r.json();
  },
  async tags() {
    const r = await fetch('/api/tags');
    if (!r.ok) throw new Error('tags failed');
    return r.json();
  },
  async create(body) {
    const r = await fetch('/api/logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error((await r.json()).errors?.join('; ') || 'create failed');
    return r.json();
  },
  async update(id, body) {
    const r = await fetch(`/api/logs/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error((await r.json()).errors?.join('; ') || 'update failed');
    return r.json();
  },
  async remove(id) {
    const r = await fetch(`/api/logs/${id}`, { method: 'DELETE' });
    if (!r.ok && r.status !== 204) throw new Error('delete failed');
  },
};

const state = {
  logs: [],
  tags: [],
  selectedId: null,
  filter: { q: '', tag: '', status: '' },
};

const els = {
  search: document.getElementById('search'),
  tagFilter: document.getElementById('tagFilter'),
  statusFilter: document.getElementById('statusFilter'),
  logList: document.getElementById('logList'),
  detail: document.getElementById('detail'),
  newBtn: document.getElementById('newBtn'),
  editor: document.getElementById('editor'),
  editorForm: document.getElementById('editorForm'),
  editorTitle: document.getElementById('editorTitle'),
  cancelBtn: document.getElementById('cancelBtn'),
};

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function renderMarkdown(src) {
  if (!src) return '<p class="muted">(empty)</p>';
  if (window.marked && typeof window.marked.parse === 'function') {
    return window.marked.parse(src, { breaks: true, gfm: true });
  }
  return `<pre>${escapeHtml(src)}</pre>`;
}

function formatDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString();
  } catch {
    return iso;
  }
}

async function refresh() {
  const [logs, tags] = await Promise.all([
    api.list(state.filter),
    api.tags(),
  ]);
  state.logs = logs;
  state.tags = tags;
  renderTagFilter();
  renderList();
  if (state.selectedId && !logs.find((l) => l.id === state.selectedId)) {
    state.selectedId = null;
  }
  renderDetail();
}

function renderTagFilter() {
  const current = els.tagFilter.value;
  const opts = ['<option value="">All</option>'];
  for (const t of state.tags) {
    opts.push(`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`);
  }
  els.tagFilter.innerHTML = opts.join('');
  if (state.tags.includes(current)) els.tagFilter.value = current;
}

function renderList() {
  if (!state.logs.length) {
    els.logList.innerHTML = '<li class="muted empty-list">No logs match.</li>';
    return;
  }
  els.logList.innerHTML = state.logs.map((log) => {
    const active = log.id === state.selectedId ? ' active' : '';
    const tags = (log.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');
    return `
      <li class="log-item${active}" data-id="${log.id}">
        <div class="log-item-row">
          <span class="status status-${escapeHtml(log.status)}">${escapeHtml(log.status)}</span>
          <span class="log-title">${escapeHtml(log.title)}</span>
        </div>
        <div class="log-meta">
          <span>${formatDate(log.createdAt)}</span>
          ${log.agent ? `<span class="agent">${escapeHtml(log.agent)}</span>` : ''}
        </div>
        <div class="tags">${tags}</div>
      </li>
    `;
  }).join('');
}

function renderDetail() {
  if (!state.selectedId) {
    els.detail.innerHTML = '<p class="empty">Select a log on the left, or create a new one.</p>';
    return;
  }
  const log = state.logs.find((l) => l.id === state.selectedId);
  if (!log) {
    els.detail.innerHTML = '<p class="empty">Log not found.</p>';
    return;
  }
  const tags = (log.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');
  els.detail.innerHTML = `
    <div class="detail-header">
      <div>
        <span class="status status-${escapeHtml(log.status)}">${escapeHtml(log.status)}</span>
        <h2>${escapeHtml(log.title)}</h2>
        <div class="log-meta">
          <span>${formatDate(log.createdAt)}</span>
          ${log.agent ? `<span class="agent">${escapeHtml(log.agent)}</span>` : ''}
        </div>
        <div class="tags">${tags}</div>
      </div>
      <div class="detail-actions">
        <button id="editBtn">Edit</button>
        <button id="deleteBtn" class="danger">Delete</button>
      </div>
    </div>
    <section class="md-section">
      <h3>Prompt</h3>
      <div class="md">${renderMarkdown(log.prompt)}</div>
    </section>
    <section class="md-section">
      <h3>Result</h3>
      <div class="md">${renderMarkdown(log.result)}</div>
    </section>
  `;
  document.getElementById('editBtn').addEventListener('click', () => openEditor(log));
  document.getElementById('deleteBtn').addEventListener('click', async () => {
    if (!confirm(`Delete "${log.title}"? This cannot be undone.`)) return;
    await api.remove(log.id);
    state.selectedId = null;
    await refresh();
  });
}

function openEditor(log) {
  els.editorForm.reset();
  els.editorTitle.textContent = log ? 'Edit log' : 'New log';
  els.editorForm.dataset.editId = log ? log.id : '';
  if (log) {
    els.editorForm.elements.title.value = log.title || '';
    els.editorForm.elements.agent.value = log.agent || '';
    els.editorForm.elements.status.value = log.status || 'success';
    els.editorForm.elements.tags.value = (log.tags || []).join(', ');
    els.editorForm.elements.prompt.value = log.prompt || '';
    els.editorForm.elements.result.value = log.result || '';
  } else {
    els.editorForm.elements.status.value = 'success';
  }
  els.editor.showModal();
  els.editorForm.elements.title.focus();
}

function parseTags(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

els.editorForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const body = {
    title: f.elements.title.value.trim(),
    agent: f.elements.agent.value.trim(),
    status: f.elements.status.value,
    tags: parseTags(f.elements.tags.value),
    prompt: f.elements.prompt.value,
    result: f.elements.result.value,
  };
  try {
    const editId = f.dataset.editId;
    if (editId) {
      await api.update(editId, body);
    } else {
      const created = await api.create(body);
      state.selectedId = created.id;
    }
    els.editor.close();
    await refresh();
  } catch (err) {
    alert(err.message || 'Save failed');
  }
});

els.cancelBtn.addEventListener('click', () => els.editor.close());

els.newBtn.addEventListener('click', () => openEditor(null));

els.logList.addEventListener('click', (e) => {
  const li = e.target.closest('.log-item');
  if (!li) return;
  state.selectedId = li.dataset.id;
  renderList();
  renderDetail();
});

let searchTimer = null;
els.search.addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.filter.q = e.target.value.trim();
    refresh();
  }, 200);
});

els.tagFilter.addEventListener('change', (e) => {
  state.filter.tag = e.target.value;
  refresh();
});

els.statusFilter.addEventListener('change', (e) => {
  state.filter.status = e.target.value;
  refresh();
});

refresh().catch((err) => {
  console.error(err);
  els.detail.innerHTML = `<p class="error">Failed to load: ${escapeHtml(err.message)}</p>`;
});
