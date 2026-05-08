/** @typedef {{ proto: string, address: string, port: number, state: string, pid: number, processName: string }} PortRow */

const $ = (id) => document.getElementById(id);

const rowsEl = $('rows');
const filterEl = $('filter');
const statusHint = $('status-hint');
const btnRefresh = $('btn-refresh');
const startupToggle = $('startup-toggle');
const infoEmpty = $('info-empty');
const infoDetail = $('info-detail');
const infPort = $('inf-port');
const infProto = $('inf-proto');
const infPid = $('inf-pid');
const infName = $('inf-name');
const infPath = $('inf-path');
const btnOpenFolder = $('btn-open-folder');
const winMin = $('win-min');
const winMax = $('win-max');
const winClose = $('win-close');
const winMaxIcon = $('win-max-icon');
const killModal = $('kill-modal');
const killModalPort = $('kill-modal-port');
const killModalPid = $('kill-modal-pid');
const killModalName = $('kill-modal-name');
const killModalCancel = $('kill-modal-cancel');
const killModalConfirm = $('kill-modal-confirm');
const portLoader = $('port-loader');

/** @type {PortRow[]} */
let allRows = [];
/** @type {PortRow | null} */
let selected = null;
let pathCache = new Map();

/** @type {'port'|'proto'|'address'|'pid'|'processName'} */
let sortKey = 'port';
/** @type {'asc'|'desc'} */
let sortDir = 'asc';

function setStatus(text) {
  statusHint.textContent = text;
}

/**
 * @param {boolean} active
 */
function setPortLoading(active) {
  if (!portLoader) return;
  portLoader.classList.toggle('is-hidden', !active);
  portLoader.setAttribute('aria-hidden', String(!active));
  portLoader.setAttribute('aria-busy', active ? 'true' : 'false');
}

function compareRows(a, b, key) {
  const dir = sortDir === 'asc' ? 1 : -1;
  if (key === 'port' || key === 'pid') {
    return (a[key] - b[key]) * dir;
  }
  const va = String(a[key] ?? '').toLowerCase();
  const vb = String(b[key] ?? '').toLowerCase();
  if (va < vb) return -1 * dir;
  if (va > vb) return 1 * dir;
  return 0;
}

function sortedCopy(rows) {
  const arr = rows.slice();
  arr.sort((a, b) => {
    const c = compareRows(a, b, sortKey);
    if (c !== 0) return c;
    if (a.port !== b.port) return a.port - b.port;
    if (a.pid !== b.pid) return a.pid - b.pid;
    return String(a.proto).localeCompare(String(b.proto));
  });
  return arr;
}

function filterList() {
  const q = (filterEl.value || '').trim().toLowerCase();
  const base = q
    ? allRows.filter((r) => {
        const blob = `${r.port} ${r.proto} ${r.address} ${r.pid} ${r.processName}`.toLowerCase();
        return blob.includes(q);
      })
    : allRows.slice();
  return sortedCopy(base);
}

function updateSortIndicators() {
  document.querySelectorAll('.th-sort').forEach((th) => {
    const k = th.getAttribute('data-sort');
    const ind = th.querySelector('.sort-ind');
    const active = k === sortKey;
    th.classList.toggle('is-active', active);
    if (ind) {
      if (!active) ind.textContent = '';
      else ind.textContent = sortDir === 'asc' ? '▲' : '▼';
    }
  });
}

function setupSortHeaders() {
  document.querySelectorAll('.th-sort').forEach((th) => {
    const k = th.getAttribute('data-sort');
    if (!k) return;
    const cycle = () => {
      if (sortKey === k) {
        sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        sortKey = k;
        sortDir = k === 'port' || k === 'pid' ? 'asc' : 'asc';
      }
      updateSortIndicators();
      renderTable();
    };
    th.addEventListener('click', cycle);
    th.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        cycle();
      }
    });
  });
  updateSortIndicators();
}

function renderTable() {
  const list = filterList();
  rowsEl.innerHTML = '';
  if (list.length === 0) {
    setStatus(
      allRows.length === 0 ? 'No ports found — try Refresh.' : 'No rows match your filter.'
    );
    updateSortIndicators();
    return;
  }
  setStatus(`${list.length} row${list.length === 1 ? '' : 's'}`);

  for (const row of list) {
    const tr = document.createElement('tr');
    if (selected && selected.pid === row.pid && selected.port === row.port && selected.proto === row.proto) {
      tr.classList.add('is-selected');
    }

    tr.innerHTML = `
      <td class="mono">${row.port}</td>
      <td class="mono">${row.proto}</td>
      <td class="mono">${escapeHtml(row.address)}</td>
      <td class="mono">${row.pid}</td>
      <td>${escapeHtml(row.processName)}</td>
      <td class="cell-actions">
        <button type="button" class="btn btn--danger btn--sm" data-action="kill">Kill</button>
      </td>
    `;

    tr.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action="kill"]');
      if (btn) {
        e.stopPropagation();
        handleKill(row);
        return;
      }
      selectRow(row, tr);
    });

    rowsEl.appendChild(tr);
  }
  updateSortIndicators();
}

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

const PATH_LOADING = 'Loading...';
const PATH_UNAVAILABLE = 'Path unavailable (system process or access denied).';

function isPathLoadingOrUnavailable(t) {
  return t === PATH_LOADING || t === PATH_UNAVAILABLE || t.startsWith('Path unavailable');
}

async function selectRow(row, trEl) {
  selected = row;
  document.querySelectorAll('.data-table tbody tr').forEach((tr) => tr.classList.remove('is-selected'));
  trEl.classList.add('is-selected');

  infoEmpty.classList.add('is-hidden');
  infoDetail.classList.remove('is-hidden');

  infPort.textContent = String(row.port);
  infProto.textContent = row.proto;
  infPid.textContent = String(row.pid);
  infName.textContent = row.processName;
  infPath.textContent = PATH_LOADING;
  btnOpenFolder.disabled = true;

  let cached = pathCache.get(row.pid);
  if (cached === undefined) {
    try {
      cached = await window.portkilla.getProcessPath(row.pid);
      pathCache.set(row.pid, cached);
    } catch (e) {
      cached = null;
    }
  }

  if (cached && cached.length > 0) {
    infPath.textContent = cached;
    btnOpenFolder.disabled = false;
  } else {
    infPath.textContent = PATH_UNAVAILABLE;
    btnOpenFolder.disabled = true;
  }
}

/**
 * @param {PortRow} row
 * @returns {Promise<boolean>}
 */
function openKillConfirmModal(row) {
  return new Promise((resolve) => {
    if (!killModal || !killModalPort || !killModalPid || !killModalName) {
      resolve(false);
      return;
    }

    killModalPort.textContent = String(row.port);
    killModalPid.textContent = String(row.pid);
    killModalName.textContent = row.processName || '—';

    killModal.classList.remove('is-hidden');
    killModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');

    let settled = false;

    const onOverlayMouseDown = (e) => {
      if (e.target === killModal) finish(false);
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    };

    const finish = (ok) => {
      if (settled) return;
      settled = true;
      killModal.removeEventListener('mousedown', onOverlayMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      killModalCancel?.removeEventListener('click', onCancel);
      killModalConfirm?.removeEventListener('click', onConfirm);
      killModal.classList.add('is-hidden');
      killModal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
      resolve(ok);
    };

    const onConfirm = () => finish(true);
    const onCancel = () => finish(false);

    killModal.addEventListener('mousedown', onOverlayMouseDown);
    document.addEventListener('keydown', onKeyDown);

    killModalCancel?.addEventListener('click', onCancel);
    killModalConfirm?.addEventListener('click', onConfirm);

    requestAnimationFrame(() => {
      killModalConfirm?.focus();
    });
  });
}

async function handleKill(row) {
  const ok = await openKillConfirmModal(row);
  if (!ok) return;

  const res = await window.portkilla.killProcess(row.pid);
  if (res.ok) {
    pathCache.delete(row.pid);
    if (selected && selected.pid === row.pid) {
      selected = null;
      infoEmpty.classList.remove('is-hidden');
      infoDetail.classList.add('is-hidden');
    }
    await loadPorts();
  } else {
    setStatus(`Error: ${res.error || 'unknown'}`);
  }
}

async function loadPorts() {
  btnRefresh.disabled = true;
  setPortLoading(true);
  try {
    allRows = await window.portkilla.listPorts();
    renderTable();
  } catch (e) {
    setStatus(`Could not load ports: ${e.message || e}`);
  } finally {
    setPortLoading(false);
    btnRefresh.disabled = false;
  }
}

function setMaximizedUi(m) {
  if (winMaxIcon) {
    winMaxIcon.textContent = m ? '\u29C9' : '\u25A1';
  }
  if (winMax) {
    winMax.title = m ? 'Restore' : 'Maximize';
    winMax.setAttribute('aria-label', m ? 'Restore' : 'Maximize');
  }
}

function setupWindowControls() {
  if (!window.portkilla.windowMinimize) return;

  document.querySelector('.titlebar__drag')?.addEventListener('dblclick', async (e) => {
    if (e.target.closest('.win-no-drag')) return;
    const m = await window.portkilla.windowToggleMaximize();
    setMaximizedUi(m);
  });

  winMin?.addEventListener('click', () => window.portkilla.windowMinimize());
  winMax?.addEventListener('click', async () => {
    const m = await window.portkilla.windowToggleMaximize();
    setMaximizedUi(m);
  });
  winClose?.addEventListener('click', () => window.portkilla.windowClose());

  window.portkilla.windowIsMaximized?.().then(setMaximizedUi);

  window.portkilla.onMaximizedChange?.((m) => setMaximizedUi(m));
}

btnRefresh.addEventListener('click', () => loadPorts());

filterEl.addEventListener('input', () => renderTable());

btnOpenFolder.addEventListener('click', async () => {
  const p = infPath.textContent;
  if (!p || isPathLoadingOrUnavailable(p)) return;
  await window.portkilla.showInFolder(p);
});

startupToggle.addEventListener('change', async () => {
  try {
    await window.portkilla.openAtLoginSet(startupToggle.checked);
  } catch (_) {
    startupToggle.checked = !startupToggle.checked;
  }
});

(async function init() {
  setupSortHeaders();
  setupWindowControls();
  try {
    startupToggle.checked = await window.portkilla.openAtLoginGet();
  } catch (_) {
    startupToggle.checked = true;
  }
  await loadPorts();
})();
