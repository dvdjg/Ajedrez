/**
 * @file src/ui/profileView.js
 * @summary Perfil local: identidad, editor de avatar por capas, privacidad, progreso y logros.
 * @requires profile.js, avatar.js, settings y componentes.
 * @usedBy App y HomeView.
 */

import { AVATAR_OPTIONS, ensureRecoveryCode, getAchievements, getProgressStats, loadProfile, loadProgress, recoverCloudProfile, saveProfile, syncProfileToCloud, usernameError } from '../core/profile.js';
import { renderProfileAvatar } from './avatar.js';
import { showToast } from './components.js';
import { t } from '../core/i18n/index.js';

const LABELS = {
  skin: 'Tono de piel', hair: 'Pelo', hairColor: 'Color de pelo', eyes: 'Ojos', shirt: 'Camiseta', accessory: 'Accesorio', bg: 'Fondo',
};
const VALUE_LABELS = {
  short: 'Corto', long: 'Largo', curly: 'Rizado', bald: 'Calvo', cap: 'Gorra',
  normal: 'Normal', happy: 'Sonriente', glasses: 'Gafas', focused: 'Concentrado',
  none: 'Ninguno', beard: 'Barba', mustache: 'Bigote', headphones: 'Auriculares', medal: 'Medalla',
};

/** Vista de perfil local con editor de avatar, privacidad y marcador de logros. */
export class ProfileView {
  constructor(app) {
    this.app = app;
    this.avatarEl = document.getElementById('profile-avatar');
    this.editorEl = document.getElementById('profile-editor');
    this.usernameInput = document.getElementById('profile-username');
    this.displayInput = document.getElementById('profile-display');
    this.bioInput = document.getElementById('profile-bio');
    this.showStatsInput = document.getElementById('profile-show-stats');
    this.showAchievementsInput = document.getElementById('profile-show-achievements');
    this.messageEl = document.getElementById('profile-message');
    this.statsEl = document.getElementById('profile-stats');
    this.achievementsEl = document.getElementById('profile-achievements');
    this.cloudButton = document.getElementById('profile-cloud-sync');
    this.cloudStatus = document.getElementById('profile-cloud-status');
    this.cloudConnected = document.getElementById('profile-cloud-connected');
    this.recoveryCodeEl = document.getElementById('profile-recovery-code');
    this.recoverUser = document.getElementById('profile-recover-username');
    this.recoverCode = document.getElementById('profile-recover-code');
    this.draft = loadProfile();
    this.bind();
  }

  bind() {
    document.getElementById('profile-back').addEventListener('click', () => this.app.navigateBack());
    document.getElementById('profile-save').addEventListener('click', () => this.save());
    this.cloudButton.addEventListener('click', () => this.syncCloud());
    document.getElementById('profile-recovery-copy').addEventListener('click', () => this.copyRecovery());
    document.getElementById('profile-cloud-unlink').addEventListener('click', () => this.unlinkCloud());
    document.getElementById('profile-recover-button').addEventListener('click', () => this.recoverCloud());
    this.editorEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-avatar-key]');
      if (!button) return;
      this.draft.avatar[button.dataset.avatarKey] = button.dataset.avatarValue;
      this.renderAvatar();
      this.renderEditor();
    });
  }

  activate() {
    this.draft = loadProfile();
    this.usernameInput.value = this.draft.username;
    this.displayInput.value = this.draft.displayName;
    this.bioInput.value = this.draft.bio;
    this.showStatsInput.checked = Boolean(this.draft.visibility?.stats);
    this.showAchievementsInput.checked = Boolean(this.draft.visibility?.achievements);
    this.messageEl.textContent = '';
    this.renderAvatar();
    this.renderEditor();
    this.renderProgress();
    this.renderCloudStatus();
  }

  refresh() { this.activate(); }
  refreshLanguage() { this.activate(); }

  renderAvatar() {
    this.avatarEl.innerHTML = renderProfileAvatar(this.draft.avatar);
  }

  renderEditor() {
    this.editorEl.innerHTML = '';
    for (const [key, values] of Object.entries(AVATAR_OPTIONS)) {
      const group = document.createElement('div');
      group.className = 'profile-editor-group';
      const title = document.createElement('span');
      title.className = 'profile-editor-label';
      title.textContent = LABELS[key] ?? key;
      const options = document.createElement('div');
      options.className = 'profile-editor-options';
      for (const value of values) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `profile-option${this.draft.avatar[key] === value ? ' is-active' : ''}`;
        button.dataset.avatarKey = key;
        button.dataset.avatarValue = value;
        button.setAttribute('aria-pressed', String(this.draft.avatar[key] === value));
        if (value.startsWith('#')) {
          button.classList.add('is-color');
          button.style.background = value;
          button.setAttribute('aria-label', `${LABELS[key]}: ${value}`);
        } else {
          button.textContent = VALUE_LABELS[value] ?? value;
        }
        options.append(button);
      }
      group.append(title, options);
      this.editorEl.append(group);
    }
  }

  renderProgress() {
    const progress = loadProgress();
    const stats = getProgressStats(progress);
    this.statsEl.innerHTML = `
      <div class="profile-stat"><span>${t('profile.statClean')}</span><strong>${stats.clean}</strong></div>
      <div class="profile-stat"><span>${t('profile.statAssisted')}</span><strong>${stats.assisted}</strong></div>
      <div class="profile-stat"><span>${t('profile.statTotal')}</span><strong>${stats.total}</strong></div>
    `;
    this.achievementsEl.innerHTML = '';
    for (const achievement of getAchievements(progress)) {
      const card = document.createElement('div');
      card.className = `profile-achievement${achievement.unlocked ? ' is-unlocked' : ''}`;
      card.innerHTML = `
        <span class="profile-achievement-icon">${achievement.unlocked ? '★' : '☆'}</span>
        <strong>${achievement.title}</strong>
        <small>${achievement.description}</small>
        <span class="profile-achievement-progress">${achievement.value}/${achievement.goal}</span>
      `;
      this.achievementsEl.append(card);
    }
  }

  renderCloudStatus() {
    const connected = Boolean(this.draft.cloudSyncedAt);
    this.cloudConnected.hidden = !connected;
    if (connected) {
      this.cloudStatus.textContent = t('profile.cloudSynced', { username: this.draft.username });
      this.recoveryCodeEl.textContent = this.draft.recoveryCode || '—';
      this.cloudButton.disabled = false;
    } else {
      this.cloudStatus.textContent = t('profile.cloudPending');
    }
  }

  async copyRecovery() {
    const code = this.draft.recoveryCode || '';
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      showToast(t('profile.recoveryCopied'), 'success');
    } catch {
      showToast(code, 'info', 5000);
    }
  }

  unlinkCloud() {
    this.draft.syncToken = '';
    this.draft.cloudSyncedAt = null;
    this.draft = saveProfile(this.draft);
    this.renderCloudStatus();
    showToast(t('profile.unlinked'), 'info');
  }

  async recoverCloud() {
    const username = this.recoverUser.value.trim().toLowerCase();
    const code = this.recoverCode.value.trim();
    if (!username || !code) {
      showToast(t('profile.recoveryNeeded'), 'info');
      return;
    }
    this.cloudStatus.textContent = t('profile.cloudRecovering');
    try {
      this.draft = await recoverCloudProfile({ username, recoveryCode: code });
      this.activate();
      showToast(t('profile.recovered'), 'success');
      this.app.views.home?.refreshProfileCard?.();
    } catch (error) {
      const message = error?.code === 'invalid-recovery' ? t('profile.recoveryInvalid') : t('profile.cloudError');
      this.cloudStatus.textContent = message;
      showToast(message, 'error', 4000);
    }
  }

  async syncCloud() {
    const username = this.usernameInput.value.trim().toLowerCase();
    const error = usernameError(username);
    if (error) {
      this.messageEl.textContent = error;
      showToast(error, 'error');
      return;
    }
    this.draft.username = username;
    this.draft.displayName = this.displayInput.value.trim().slice(0, 40);
    this.draft.bio = this.bioInput.value.trim().slice(0, 160);
    ensureRecoveryCode(this.draft);
    this.cloudButton.disabled = true;
    this.cloudStatus.textContent = t('profile.cloudSyncing');
    try {
      const data = await syncProfileToCloud(this.draft, loadProgress());
      this.draft.cloudSyncedAt = Date.now();
      this.draft.id = data.profile?.id || this.draft.id;
      this.draft = saveProfile(this.draft);
      this.cloudStatus.textContent = t('profile.cloudSynced', { username: this.draft.username });
      showToast(t('profile.cloudSyncedToast'), 'success');
      this.app.views.home?.refreshProfileCard?.();
    } catch (syncError) {
      const code = syncError?.code;
      const message = code === 'username-taken'
        ? t('profile.cloudTaken')
        : code === 'invalid-username'
          ? t('profile.usernameInvalid')
          : t('profile.cloudError');
      this.cloudStatus.textContent = message;
      showToast(message, 'error', 4000);
    } finally {
      this.cloudButton.disabled = false;
    }
  }

  save() {
    const username = this.usernameInput.value.trim().toLowerCase();
    const error = usernameError(username);
    if (error) {
      this.messageEl.textContent = error;
      showToast(error, 'error');
      return;
    }
    this.draft = saveProfile({
      ...this.draft,
      username,
      displayName: this.displayInput.value.trim().slice(0, 40),
      bio: this.bioInput.value.trim().slice(0, 160),
      visibility: {
        stats: this.showStatsInput.checked,
        achievements: this.showAchievementsInput.checked,
      },
    });
    this.usernameInput.value = this.draft.username;
    this.messageEl.textContent = '';
    showToast(t('profile.saved'), 'success');
    this.app.views.home?.refreshProfileCard?.();
    if (this.draft.syncToken && this.draft.cloudSyncedAt) {
      syncProfileToCloud(this.draft, loadProgress()).then((data) => {
        this.draft.cloudSyncedAt = Date.now();
        if (data.profile?.id) this.draft.id = data.profile.id;
        this.draft = saveProfile(this.draft);
        this.renderCloudStatus();
      }).catch(() => {});
    }
  }
}
