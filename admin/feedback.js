const STATUS_LABELS = {
  received: 'Recibido',
  reviewing: 'En revisión',
  answered: 'Respondido',
  closed: 'Cerrado',
};
const CATEGORY_LABELS = {
  suggestion: 'Sugerencia',
  bug: 'Error',
  other: 'Otro',
};
const TOKEN_KEY = 'ajedrez.admin.token';

const loginView = document.getElementById('login-view');
const panelView = document.getElementById('panel-view');
const loginForm = document.getElementById('login-form');
const tokenInput = document.getElementById('admin-token');
const loginError = document.getElementById('login-error');
const loginSubmit = document.getElementById('login-submit');
const logoutButton = document.getElementById('logout-button');
const listEl = document.getElementById('feedback-list');
const totalEl = document.getElementById('feedback-total');
const filterQuery = document.getElementById('filter-q');
const filterStatus = document.getElementById('filter-status');
const filterCategory = document.getElementById('filter-category');
const refreshButton = document.getElementById('refresh-button');
const detailEmpty = document.getElementById('detail-empty');
const detailEl = document.getElementById('detail');
const detailNick = document.getElementById('detail-nick');
const detailContext = document.getElementById('detail-context');
const detailStatus = document.getElementById('detail-status');
const detailMessage = document.getElementById('detail-message');
const replyStatus = document.getElementById('reply-status');
const replyText = document.getElementById('reply-text');
const saveReply = document.getElementById('save-reply');
const saveStatus = document.getElementById('save-status');

let token = sessionStorage.getItem(TOKEN_KEY) || '';
let items = [];
let selectedId = null;
let loadToken = 0;

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function setText(el, text) {
  el.textContent = text;
}

function showLogin(message = '') {
  loginView.hidden = false;
  panelView.hidden = true;
  logoutButton.hidden = true;
  loginError.hidden = !message;
  loginError.textContent = message;
  tokenInput.value = '';
  detailEl.hidden = true;
  detailEmpty.hidden = false;
  tokenInput.focus();
}

function showPanel() {
  loginView.hidden = true;
  panelView.hidden = false;
  logoutButton.hidden = false;
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers ?? {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`/api/admin/feedback${path}`, { ...options, headers, cache: 'no-store' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `HTTP ${response.status}`);
    error.status = response.status;
    error.code = data.error || 'http-error';
    throw error;
  }
  return data;
}

async function loadList({ keepSelection = true } = {}) {
  const requestId = ++loadToken;
  const params = new URLSearchParams();
  if (filterStatus.value) params.set('status', filterStatus.value);
  if (filterCategory.value) params.set('category', filterCategory.value);
  if (filterQuery.value.trim()) params.set('q', filterQuery.value.trim());
  totalEl.textContent = 'Cargando…';
  try {
    const data = await api(`?${params.toString()}`);
    if (requestId !== loadToken) return;
    items = Array.isArray(data.items) ? data.items : [];
    totalEl.textContent = `${data.total ?? items.length} mensaje${(data.total ?? items.length) === 1 ? '' : 's'}`;
    if (!keepSelection || !items.some((item) => item.id === selectedId)) {
      selectedId = items[0]?.id ?? null;
    }
    renderList();
    renderDetail();
  } catch (error) {
    if (requestId !== loadToken) return;
    if (error.status === 401 || error.code === 'unauthorized') {
      token = '';
      sessionStorage.removeItem(TOKEN_KEY);
      showLogin('Clave incorrecta o sesión caducada.');
      return;
    }
    totalEl.textContent = 'No se pudo cargar';
    listEl.replaceChildren();
    const message = document.createElement('p');
    message.className = 'empty';
    message.textContent = `Error al cargar: ${error.message}`;
    listEl.append(message);
  }
}

function renderList() {
  listEl.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'No hay mensajes con estos filtros.';
    listEl.append(empty);
    return;
  }
  for (const item of items) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `feedback-card${item.id === selectedId ? ' is-active' : ''}`;
    card.dataset.id = item.id;

    const top = document.createElement('div');
    top.className = 'feedback-card-top';
    const nick = document.createElement('strong');
    nick.textContent = item.nickname;
    const pill = document.createElement('span');
    pill.className = `pill ${item.status}`;
    pill.textContent = STATUS_LABELS[item.status] ?? item.status;
    top.append(nick, pill);

    const meta = document.createElement('span');
    meta.className = 'preview';
    meta.textContent = `${CATEGORY_LABELS[item.category] ?? item.category} · ${formatDate(item.createdAt)}`;

    const preview = document.createElement('span');
    preview.className = 'preview';
    preview.textContent = item.message;

    card.append(top, meta, preview);
    card.addEventListener('click', () => {
      selectedId = item.id;
      renderList();
      renderDetail();
    });
    listEl.append(card);
  }
}

function renderDetail() {
  const item = items.find((entry) => entry.id === selectedId) ?? null;
  detailEmpty.hidden = Boolean(item);
  detailEl.hidden = !item;
  if (!item) return;
  detailNick.textContent = `${item.nickname} · ${CATEGORY_LABELS[item.category] ?? item.category}`;
  detailContext.textContent = `${formatDate(item.createdAt)} · versión ${item.version || '—'} · pantalla ${item.page || '—'} · idioma ${item.language || '—'}`;
  detailStatus.className = `pill ${item.status}`;
  detailStatus.textContent = STATUS_LABELS[item.status] ?? item.status;
  detailMessage.textContent = item.message;
  replyStatus.value = item.status;
  replyText.value = item.adminReply || '';
  saveStatus.textContent = item.repliedAt ? `Respondido el ${formatDate(item.repliedAt)}` : '';
  saveStatus.className = 'status';
}

async function saveCurrentReply() {
  const item = items.find((entry) => entry.id === selectedId);
  if (!item) return;
  saveReply.disabled = true;
  saveStatus.textContent = 'Guardando…';
  saveStatus.className = 'status';
  try {
    const data = await api(`/${encodeURIComponent(item.id)}`, {
      method: 'POST',
      body: JSON.stringify({ status: replyStatus.value, adminReply: replyText.value }),
    });
    const updated = data.item;
    const index = items.findIndex((entry) => entry.id === updated.id);
    if (index >= 0) items[index] = updated;
    renderList();
    renderDetail();
    saveStatus.textContent = 'Guardado.';
    saveStatus.className = 'status ok';
  } catch (error) {
    saveStatus.textContent = `No se pudo guardar: ${error.message}`;
    saveStatus.className = 'status error';
    if (error.status === 401) {
      token = '';
      sessionStorage.removeItem(TOKEN_KEY);
      showLogin('Clave incorrecta o sesión caducada.');
    }
  } finally {
    saveReply.disabled = false;
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const candidate = tokenInput.value.trim();
  if (!candidate) return;
  loginError.hidden = true;
  loginSubmit.disabled = true;
  token = candidate;
  try {
    await loadList();
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
      showPanel();
      tokenInput.value = '';
    }
  } finally {
    loginSubmit.disabled = false;
  }
});

logoutButton.addEventListener('click', () => {
  token = '';
  sessionStorage.removeItem(TOKEN_KEY);
  showLogin();
});

filterStatus.addEventListener('change', () => loadList());
filterCategory.addEventListener('change', () => loadList());
let queryTimer = null;
filterQuery.addEventListener('input', () => {
  window.clearTimeout(queryTimer);
  queryTimer = window.setTimeout(() => loadList(), 250);
});
refreshButton.addEventListener('click', () => loadList());
saveReply.addEventListener('click', saveCurrentReply);
replyText.addEventListener('input', () => {
  if (replyText.value.trim() && replyStatus.value === 'received') replyStatus.value = 'answered';
  if (!replyText.value.trim() && replyStatus.value === 'answered') replyStatus.value = 'received';
});

if (token) {
  loginView.hidden = true;
  panelView.hidden = false;
  logoutButton.hidden = false;
  loadList().then(() => {
    if (!token) return;
    showPanel();
  });
} else {
  showLogin();
}
