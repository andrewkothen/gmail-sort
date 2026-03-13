/* Email Sort — frontend logic */

// ── State ────────────────────────────────────────────────────────────────────
const state = {
  authenticated: false,
  labels: [],
  filters: {
    olderThanDays: null,
    newerThanDays: null,
    hasAttachment: null,
    isUnread: null,
    isImportant: null,
    isStarred: null,
    categories: [],
    labels: [],
    fromAddresses: [],
    subjectContains: '',
    rawQuery: '',
  },
  previewMessages: [],
  allMatchedIds: [],
  selectedIds: new Set(),
};

// ── DOM refs ─────────────────────────────────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

// ── Utilities ─────────────────────────────────────────────────────────────────

function showToast(msg, type = 'success', duration = 3500) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast ${type}`;
  t.style.display = 'block';
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.style.display = 'none'; }, duration);
}

function setProgress(show, text = 'Working…') {
  $('#progress-overlay').style.display = show ? 'flex' : 'none';
  $('#progress-text').textContent = text;
}

async function api(path, method = 'GET', body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const r = await fetch(path, opts);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

async function checkAuth() {
  try {
    const d = await api('/api/auth/status');
    state.authenticated = d.authenticated;
  } catch {
    state.authenticated = false;
  }
  renderAuth();
}

function renderAuth() {
  const label = $('#auth-label');
  const btn   = $('#auth-btn');
  const gate  = $('#auth-gate');
  const main  = $('#main-widget');

  if (state.authenticated) {
    label.textContent = '✓ Connected to Gmail';
    label.style.color = '#22c55e';
    btn.textContent = 'Disconnect';
    btn.className = 'btn btn-sm btn-danger';
    btn.style.display = 'inline-flex';
    gate.style.display = 'none';
    main.style.display = 'block';
    loadLabels();
  } else {
    label.textContent = 'Not connected';
    label.style.color = '';
    btn.style.display = 'none';
    gate.style.display = 'block';
    main.style.display = 'none';
  }
}

$('#login-btn').addEventListener('click', async () => {
  try {
    const { url } = await api('/api/auth/login');
    const popup = window.open(url, '_blank', 'width=500,height=620');
    const poll = setInterval(async () => {
      try {
        const d = await api('/api/auth/status');
        if (d.authenticated) {
          clearInterval(poll);
          state.authenticated = true;
          renderAuth();
        }
      } catch {}
    }, 1500);
  } catch (e) {
    showToast(e.message, 'error');
  }
});

$('#auth-btn').addEventListener('click', async () => {
  if (!confirm('Disconnect Gmail?')) return;
  try {
    await api('/api/auth/logout', 'POST');
    state.authenticated = false;
    state.previewMessages = [];
    state.allMatchedIds = [];
    state.selectedIds.clear();
    renderAuth();
  } catch (e) {
    showToast(e.message, 'error');
  }
});

// ── Labels ────────────────────────────────────────────────────────────────────

async function loadLabels() {
  try {
    const d = await api('/api/labels');
    state.labels = d.labels.filter((l) => l.type !== 'system' ||
      ['INBOX','SENT','TRASH','SPAM','STARRED','IMPORTANT','UNREAD'].includes(l.id) === false
    );
    // User-created labels
    const userLabels = d.labels.filter((l) => l.type === 'user');
    renderLabelChips(userLabels);
    populateLabelSelects(userLabels);
  } catch (e) {
    $('#label-chips').innerHTML = `<span class="muted">${e.message}</span>`;
  }
}

function renderLabelChips(labels) {
  const container = $('#label-chips');
  if (!labels.length) { container.innerHTML = '<span class="muted">No user labels found</span>'; return; }
  container.innerHTML = '';
  labels.forEach((l) => {
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.textContent = l.name;
    btn.dataset.labelId = l.id;
    btn.dataset.labelName = l.name;
    btn.addEventListener('click', () => {
      btn.classList.toggle('active');
      const names = state.filters.labels;
      const idx = names.indexOf(l.name);
      if (idx === -1) names.push(l.name);
      else names.splice(idx, 1);
    });
    container.appendChild(btn);
  });
}

function populateLabelSelects(labels) {
  const applySelect  = $('#apply-label-select');
  const removeSelect = $('#remove-label-select');
  [applySelect, removeSelect].forEach((sel) => {
    const first = sel.options[0];
    sel.innerHTML = '';
    sel.appendChild(first);
    labels.forEach((l) => {
      const o = new Option(l.name, l.id);
      sel.appendChild(o);
    });
  });
}

// ── Toggle groups ─────────────────────────────────────────────────────────────

function setupToggleGroup(containerId, stateKey) {
  const container = $(`#${containerId}`);
  const btns = $$(`#${containerId} .tog`);
  btns.forEach((b) => {
    // Set initial active
    if (b.dataset.active) b.classList.add('active');
    b.addEventListener('click', () => {
      btns.forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      const val = b.dataset.val;
      state.filters[stateKey] = val === 'null' ? null : val === 'true' ? true : false;
    });
  });
}

setupToggleGroup('f-important',  'isImportant');
setupToggleGroup('f-unread',     'isUnread');
setupToggleGroup('f-attachment', 'hasAttachment');
setupToggleGroup('f-starred',    'isStarred');

// ── Age presets ───────────────────────────────────────────────────────────────

$$('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    $$('[data-preset]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const days = parseInt(btn.dataset.preset, 10);
    $('#f-older').value = days;
    state.filters.olderThanDays = days;
    state.filters.newerThanDays = null;
    $('#f-newer').value = '';
  });
});

$('#f-older').addEventListener('input', () => {
  $$('[data-preset]').forEach((b) => b.classList.remove('active'));
  const v = parseInt($('#f-older').value, 10);
  state.filters.olderThanDays = isNaN(v) ? null : v;
});
$('#f-newer').addEventListener('input', () => {
  const v = parseInt($('#f-newer').value, 10);
  state.filters.newerThanDays = isNaN(v) ? null : v;
});

// ── Category chips ────────────────────────────────────────────────────────────

$$('[data-cat]').forEach((btn) => {
  btn.addEventListener('click', () => {
    btn.classList.toggle('active');
    const cats = state.filters.categories;
    const c = btn.dataset.cat;
    const idx = cats.indexOf(c);
    if (idx === -1) cats.push(c);
    else cats.splice(idx, 1);
  });
});

// ── Text inputs ───────────────────────────────────────────────────────────────

$('#f-from').addEventListener('input', () => {
  const raw = $('#f-from').value;
  state.filters.fromAddresses = raw.split(',').map((s) => s.trim()).filter(Boolean);
});
$('#f-subject').addEventListener('input', () => {
  state.filters.subjectContains = $('#f-subject').value.trim();
});
$('#f-raw').addEventListener('input', () => {
  state.filters.rawQuery = $('#f-raw').value.trim();
});

// ── Preview ───────────────────────────────────────────────────────────────────

$('#preview-btn').addEventListener('click', runPreview);

async function runPreview() {
  setProgress(true, 'Searching…');
  try {
    const limit = parseInt($('#f-limit').value, 10) || 500;
    const d = await api('/api/filter/preview', 'POST', {
      filters: state.filters,
      maxResults: limit,
    });

    state.previewMessages = d.messages;
    state.allMatchedIds   = d.allIds;
    state.selectedIds     = new Set(d.allIds); // default: all selected

    // Show query
    $('#query-display').style.display = d.query ? 'flex' : 'none';
    $('#query-text').textContent = d.query || '(none)';

    renderResults(d.estimatedTotal);
    renderActions();
  } catch (e) {
    showToast(e.message, 'error');
  } finally {
    setProgress(false);
  }
}

// ── Results ───────────────────────────────────────────────────────────────────

function renderResults(estimatedTotal) {
  const panel = $('#results-panel');
  panel.style.display = 'block';

  const total = state.allMatchedIds.length;
  $('#results-summary').textContent =
    `${total.toLocaleString()} emails matched` +
    (estimatedTotal > total ? ` (Gmail estimates ~${estimatedTotal.toLocaleString()})` : '');

  const list = $('#email-list');
  list.innerHTML = '';

  if (!state.previewMessages.length) {
    list.innerHTML = '<p class="muted center" style="padding:20px">No emails matched.</p>';
    $('#truncation-note').style.display = 'none';
    return;
  }

  state.previewMessages.forEach((msg) => {
    const row = document.createElement('div');
    row.className = 'email-row' +
      (state.selectedIds.has(msg.id) ? ' selected' : '') +
      (msg.labelIds.includes('UNREAD') ? ' unread' : '');
    row.dataset.id = msg.id;

    const isImportant  = msg.labelIds.includes('IMPORTANT');
    const hasAttach    = msg.labelIds.includes('HAS_ATTACHMENT') ||
                         msg.snippet?.includes('📎');
    const dateStr = formatDate(msg.date);

    row.innerHTML = `
      <div class="email-check">
        <input type="checkbox" ${state.selectedIds.has(msg.id) ? 'checked' : ''} />
      </div>
      <div class="email-body">
        <div class="email-from">${escHtml(msg.from)}</div>
        <div class="email-subject">${escHtml(msg.subject)}</div>
        <div class="email-snippet">${escHtml(msg.snippet)}</div>
      </div>
      <div class="email-meta">
        <span>${dateStr}</span>
        ${isImportant ? '<span class="email-badge badge-important">★ Important</span>' : ''}
        ${hasAttach ? '<span class="email-badge badge-attach">📎</span>' : ''}
      </div>`;

    const cb = row.querySelector('input[type="checkbox"]');
    cb.addEventListener('change', () => {
      if (cb.checked) {
        state.selectedIds.add(msg.id);
        row.classList.add('selected');
      } else {
        state.selectedIds.delete(msg.id);
        row.classList.remove('selected');
      }
      updateActionCount();
    });

    list.appendChild(row);
  });

  const truncNote = $('#truncation-note');
  truncNote.style.display = total > 25 ? 'block' : 'none';
  if (total > 25) {
    truncNote.textContent =
      `Showing ${state.previewMessages.length} previews. All ${total.toLocaleString()} matched IDs are queued for bulk actions.`;
  }

  // Select-all
  const selAll = $('#select-all');
  selAll.checked = state.selectedIds.size === state.allMatchedIds.length;
  selAll.indeterminate =
    state.selectedIds.size > 0 &&
    state.selectedIds.size < state.allMatchedIds.length;
}

$('#select-all').addEventListener('change', () => {
  const checked = $('#select-all').checked;
  if (checked) {
    state.allMatchedIds.forEach((id) => state.selectedIds.add(id));
  } else {
    state.selectedIds.clear();
  }
  // Reflect on visible checkboxes
  $$('.email-row').forEach((row) => {
    const cb = row.querySelector('input[type="checkbox"]');
    const id = row.dataset.id;
    cb.checked = state.selectedIds.has(id);
    row.classList.toggle('selected', state.selectedIds.has(id));
  });
  updateActionCount();
});

function updateActionCount() {
  const n = state.selectedIds.size;
  $('#action-count').textContent =
    `${n.toLocaleString()} email${n !== 1 ? 's' : ''} selected`;
}

// ── Actions ───────────────────────────────────────────────────────────────────

function renderActions() {
  const panel = $('#actions-panel');
  panel.style.display = 'block';
  updateActionCount();
}

$$('.action-btn[data-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.dataset.action;
    executeAction(action);
  });
});

async function executeAction(action) {
  const ids = [...state.selectedIds];
  if (!ids.length) { showToast('No emails selected.', 'error'); return; }

  let labelId = null;
  let labelName = null;

  if (action === 'applyLabel') {
    labelId   = $('#apply-label-select').value || null;
    labelName = $('#apply-label-new').value.trim() || null;
    if (!labelId && !labelName) {
      showToast('Choose or type a label name first.', 'error'); return;
    }
  }
  if (action === 'removeLabel') {
    labelId = $('#remove-label-select').value;
    if (!labelId) { showToast('Choose a label to remove first.', 'error'); return; }
  }

  const actionLabels = {
    archive: 'Archive',
    trash: 'Move to Trash',
    markRead: 'Mark as Read',
    markUnread: 'Mark as Unread',
    star: 'Star',
    unstar: 'Unstar',
    applyLabel: 'Apply Label',
    removeLabel: 'Remove Label',
  };

  const confirmed = confirm(
    `${actionLabels[action]} ${ids.length.toLocaleString()} email${ids.length !== 1 ? 's' : ''}?`
  );
  if (!confirmed) return;

  setProgress(true, `${actionLabels[action]}ing ${ids.length.toLocaleString()} emails…`);
  try {
    const d = await api('/api/action', 'POST', { action, ids, labelId, labelName });
    showToast(`✓ ${actionLabels[action]}d ${d.modified.toLocaleString()} emails`, 'success');
    // Reset selection and re-run preview to refresh
    if (['archive','trash'].includes(action)) {
      state.selectedIds.clear();
      state.previewMessages = [];
      state.allMatchedIds = [];
      $('#results-panel').style.display = 'none';
      $('#actions-panel').style.display = 'none';
    }
  } catch (e) {
    showToast(e.message, 'error');
  } finally {
    setProgress(false);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffMs = now - d;
    const diffDays = Math.floor(diffMs / 86400000);
    if (diffDays === 0) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diffDays < 7)  return d.toLocaleDateString([], { weekday: 'short' });
    if (diffDays < 365) return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return d.toLocaleDateString([], { year: 'numeric', month: 'short' });
  } catch {
    return dateStr;
  }
}

// ── Init ──────────────────────────────────────────────────────────────────────
checkAuth();
