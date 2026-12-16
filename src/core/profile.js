/**
 * @file src/core/profile.js
 * @summary Perfil local persistente, progreso limpio/asistido y logros del jugador.
 * @requires localStorage.
 * @usedBy ProfileView, CatalogView y HomeView.
 */

const PROFILE_KEY = 'ajedrez.profile.v1';
const PROGRESS_KEY = 'ajedrez.progress.v1';

export const DEFAULT_AVATAR = {
  skin: '#edb894', hair: 'short', hairColor: '#3b2a1d', eyes: 'normal',
  shirt: '#2e5b40', accessory: 'none', bg: '#e7efe8',
};

export const AVATAR_OPTIONS = {
  skin: ['#edb894', '#d9a37f', '#b97d58', '#8a5a3c', '#f3c9a5'],
  hair: ['short', 'long', 'curly', 'bald', 'cap'],
  hairColor: ['#3b2a1d', '#6b4b35', '#b07a3f', '#c9c9c9', '#1f1a17'],
  eyes: ['normal', 'happy', 'glasses', 'focused'],
  shirt: ['#2e5b40', '#3d6f8e', '#b98a45', '#8a4f4f', '#4e5b7c', '#5c7f8f'],
  accessory: ['none', 'beard', 'mustache', 'headphones', 'medal'],
  bg: ['#e7efe8', '#f5e8cd', '#dfe9ec', '#f2d5cf', '#e5dfd2', '#d9e3d2'],
};

export function loadProfile() {
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? '{}') ?? {}; } catch { stored = {}; }
  return {
    id: stored.id || `local-${Math.random().toString(36).slice(2, 10)}`,
    username: stored.username || 'invitado',
    displayName: stored.displayName || '',
    bio: stored.bio || '',
    avatar: { ...DEFAULT_AVATAR, ...(stored.avatar ?? {}) },
    visibility: { stats: true, achievements: true, ...(stored.visibility ?? {}) },
    createdAt: stored.createdAt || Date.now(),
    updatedAt: stored.updatedAt || Date.now(),
    syncToken: stored.syncToken || '',
    cloudSyncedAt: stored.cloudSyncedAt || null,
  };
}

export function usernameError(username) {
  const value = String(username ?? '').trim();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(value)) return 'El usuario debe tener entre 3 y 20 caracteres: letras, números o guion bajo.';
  return '';
}

export function saveProfile(profile) {
  const next = { ...profile, updatedAt: Date.now() };
  localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  return next;
}

export function loadProgress() {
  try {
    const stored = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}') ?? {};
    return { records: stored.records ?? {}, activities: Array.isArray(stored.activities) ? stored.activities : [] };
  } catch {
    return { records: {}, activities: [] };
  }
}

export function saveProgress(progress) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
}

export function recordActivity({ type, id, title, level, clean }) {
  const progress = loadProgress();
  const key = `${type}:${id}`;
  const previous = progress.records[key] ?? { type, id, title, level, cleanBest: false, assistedBest: false, attempts: 0 };
  const record = {
    ...previous,
    title: title || previous.title,
    level: level || previous.level,
    attempts: (previous.attempts ?? 0) + 1,
    cleanBest: previous.cleanBest || Boolean(clean),
    assistedBest: previous.assistedBest || !clean,
    lastAt: Date.now(),
  };
  progress.records[key] = record;
  progress.activities.unshift({ type, id, title, level, clean: Boolean(clean), at: Date.now() });
  progress.activities = progress.activities.slice(0, 50);
  saveProgress(progress);
  return record;
}

export function getProgressStats(progress = loadProgress()) {
  const records = Object.values(progress.records ?? {});
  return {
    total: records.length,
    clean: records.filter((item) => item.cleanBest).length,
    assisted: records.filter((item) => !item.cleanBest && item.assistedBest).length,
    cleanTotal: records.filter((item) => item.cleanBest).reduce((sum, item) => sum + (item.attempts ?? 1), 0),
  };
}

export const ACHIEVEMENTS = [
  { id: 'firstClean', icon: 'check', goal: 1, title: 'Primer logro limpio', description: 'Supera una posición sin ayuda.', countable: (p) => Object.values(p.records).filter((r) => r.cleanBest).length },
  { id: 'fiveClean', icon: 'target', goal: 5, title: 'Cinco limpias', description: 'Supera cinco posiciones distintas sin ayuda.', countable: (p) => Object.values(p.records).filter((r) => r.cleanBest).length },
  { id: 'tenClean', icon: 'trophy', goal: 10, title: 'Diez limpias', description: 'Supera diez posiciones distintas sin ayuda.', countable: (p) => Object.values(p.records).filter((r) => r.cleanBest).length },
  { id: 'challengeClean', icon: 'flag-check', goal: 3, title: 'Cazador de desafíos', description: 'Resuelve tres desafíos limpios.', countable: (p) => Object.values(p.records).filter((r) => r.type === 'challenge' && r.cleanBest).length },
  { id: 'assisted', icon: 'book', goal: 1, title: 'Aprender también cuenta', description: 'Completa una actividad con ayuda.', countable: (p) => Object.values(p.records).filter((r) => r.assistedBest).length },
];

export function getAchievements(progress = loadProgress()) {
  return ACHIEVEMENTS.map((item) => {
    const value = Math.min(item.goal, item.countable(progress));
    return { ...item, value, unlocked: value >= item.goal };
  });
}


function profileApiBase() {
  const configured = window.AJEDREZ_HUB_URL || document.querySelector('meta[name="ajedrez-hub-url"]')?.content;
  let base = configured || window.location.origin;
  try {
    const url = new URL(base, window.location.href);
    if (url.protocol === 'ws:') url.protocol = 'http:';
    if (url.protocol === 'wss:') url.protocol = 'https:';
    base = url.origin;
  } catch {}
  return base.replace(/\/$/, '');
}

export function ensureSyncToken(profile) {
  if (profile.syncToken) return profile.syncToken;
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  profile.syncToken = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  return profile.syncToken;
}

export async function syncProfileToCloud(profile, progress = loadProgress()) {
  const token = ensureSyncToken(profile);
  const response = await fetch(`${profileApiBase()}/api/profile/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token,
      profile: {
        username: profile.username,
        displayName: profile.displayName,
        bio: profile.bio,
        avatar: profile.avatar,
        visibility: profile.visibility,
      },
      progress: { records: progress.records },
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `HTTP ${response.status}`);
    error.code = data.error || 'http-error';
    throw error;
  }
  return data;
}

export async function fetchCloudProfile(username) {
  const response = await fetch(`${profileApiBase()}/api/profile/${encodeURIComponent(username)}`, { cache: 'no-store' });
  if (!response.ok) return null;
  const data = await response.json();
  return data.profile ?? null;
}
