/**
 * @file src/ui/tournamentsView.js
 * @summary Torneos MVP: listado, creación, inscripción, inicio de liga y reporte de resultados por el administrador.
 * @requires profile.js (API), componentes e i18n.
 * @usedBy App.
 */

import { createTournament, fetchTournament, fetchTournaments, joinTournament, reportTournamentMatch, startTournament, loadProfile } from '../core/profile.js';
import { showToast } from './components.js';
import { t } from '../core/i18n/index.js';

/** Vista de torneos con liga round-robin y administración por el organizador. */
export class TournamentsView {
  constructor(app) {
    this.app = app;
    this.listEl = document.getElementById('tournaments-list');
    this.detailEl = document.getElementById('tournaments-detail');
    this.nameInput = document.getElementById('tournament-name');
    this.descInput = document.getElementById('tournament-desc');
    this.selectedId = null;
    this.tournaments = [];
    this.detail = null;
    this.bind();
  }

  bind() {
    document.getElementById('tournaments-back').addEventListener('click', () => this.app.navigateBack());
    document.getElementById('tournament-create').addEventListener('click', () => this.create());
    this.listEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-tournament-id]');
      if (button) this.open(button.dataset.tournamentId);
    });
    this.detailEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-tournament-action]');
      if (!button) return;
      this.action(button.dataset.tournamentAction, button.dataset.matchId, button.dataset.result);
    });
  }

  activate() { this.refresh(); }
  refresh() { this.load(); }
  refreshLanguage() { this.load(); }

  async load() {
    try {
      const data = await fetchTournaments();
      this.tournaments = data.tournaments ?? [];
      this.renderList();
      if (this.selectedId) await this.open(this.selectedId, false);
      else if (this.tournaments[0]) await this.open(this.tournaments[0].id, false);
      else this.renderEmpty();
    } catch {
      this.listEl.innerHTML = `<p class="field-help">${t('tournaments.needCloud')}</p>`;
      this.detailEl.innerHTML = '';
    }
  }

  renderList() {
    this.listEl.innerHTML = '';
    for (const tournament of this.tournaments) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `catalog-item${tournament.id === this.selectedId ? ' is-active' : ''}`;
      button.dataset.tournamentId = tournament.id;
      button.innerHTML = `<strong>${escapeHtml(tournament.name)}</strong><small>${t(`tournaments.status_${tournament.status}`)} · ${tournament.player_count ?? 0} jugadores · Liga</small>`;
      this.listEl.append(button);
    }
  }

  async open(id, rerender = true) {
    this.selectedId = id;
    if (rerender) this.renderList();
    try {
      const data = await fetchTournament(id);
      this.detail = data.tournament;
      this.renderDetail();
    } catch {
      this.detailEl.innerHTML = `<p class="field-help">${t('tournaments.loadError')}</p>`;
    }
  }

  renderDetail() {
    const d = this.detail;
    if (!d) return;
    const me = loadProfile();
    const isAdmin = me.id === d.organizer_id;
    const joined = (d.players ?? []).some((p) => p.profile_id === me.id);
    const actions = [];
    if (d.status === 'registration' && !joined) actions.push(`<button class="btn btn-primary btn-sm" type="button" data-tournament-action="join">${t('tournaments.join')}</button>`);
    if (d.status === 'registration' && isAdmin) actions.push(`<button class="btn btn-secondary btn-sm" type="button" data-tournament-action="start">${t('tournaments.start')}</button>`);
    const players = (d.players ?? []).map((p) => `<li>${escapeHtml(p.display_name || '@' + p.username)}${p.role === 'admin' ? ' · admin' : ''}</li>`).join('');
    const standings = this.standings(d);
    const matchRows = (d.matches ?? []).map((m) => {
      const result = m.result ? t(`tournaments.result_${m.result}`) : '—';
      const adminButtons = isAdmin && m.status !== 'finished'
        ? ['white', 'draw', 'black'].map((r) => `<button class="btn btn-ghost btn-sm" type="button" data-tournament-action="report" data-match-id="${m.id}" data-result="${r}">${t(`tournaments.result_${r}`)}</button>`).join('')
        : '';
      return `<tr><td>${m.round}</td><td>@${escapeHtml(m.white_username ?? '?')}</td><td>@${escapeHtml(m.black_username ?? '?')}</td><td>${result}</td><td>${adminButtons}</td></tr>`;
    }).join('');
    this.detailEl.innerHTML = `
      <span class="lesson-kind">${t(`tournaments.status_${d.status}`)} · ${t('tournaments.format_round-robin')}</span>
      <h2>${escapeHtml(d.name)}</h2>
      <p class="field-help">${escapeHtml(d.description || '')}</p>
      <div class="lessons-actions">${actions.join('')}</div>
      <h3>${t('tournaments.playersTitle')}</h3>
      <ul>${players}</ul>
      ${standings ? `<h3>${t('tournaments.standingsTitle')}</h3>${standings}` : ''}
      ${(d.matches ?? []).length ? `<h3>${t('tournaments.matchesTitle')}</h3><div class="tournaments-table-wrap"><table class="tournaments-table"><thead><tr><th>R</th><th>${t('tournaments.white')}</th><th>${t('tournaments.black')}</th><th>${t('tournaments.result')}</th><th></th></tr></thead><tbody>${matchRows}</tbody></table></div>` : ''}
    `;
  }

  standings(d) {
    if (!d.matches?.length) return '';
    const table = new Map();
    for (const p of d.players ?? []) table.set(p.profile_id, { name: p.display_name || '@' + p.username, points: 0, played: 0 });
    for (const m of d.matches) {
      if (m.status !== 'finished') continue;
      const w = table.get(m.white_id); const b = table.get(m.black_id);
      if (w) w.played += 1; if (b) b.played += 1;
      if (m.result === 'white' && w) w.points += 1;
      if (m.result === 'black' && b) b.points += 1;
      if (m.result === 'draw' && w && b) { w.points += 0.5; b.points += 0.5; }
    }
    const rows = [...table.values()].sort((a, b) => b.points - a.points).map((p, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(p.name)}</td><td>${p.played}</td><td>${p.points}</td></tr>`).join('');
    return `<div class="tournaments-table-wrap"><table class="tournaments-table"><thead><tr><th>#</th><th>${t('tournaments.player')}</th><th>PJ</th><th>Pts</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  renderEmpty() {
    this.detailEl.innerHTML = `<p class="field-help">${t('tournaments.empty')}</p>`;
  }

  async create() {
    const name = this.nameInput.value.trim();
    if (name.length < 3) { showToast(t('tournaments.nameNeeded'), 'info'); return; }
    try {
      const data = await createTournament({ name, description: this.descInput.value.trim(), visibility: 'public' });
      this.nameInput.value = '';
      this.descInput.value = '';
      this.selectedId = data.tournament?.id ?? null;
      showToast(t('tournaments.created'), 'success');
      await this.load();
    } catch (error) {
      showToast(error?.code === 'unauthorized' ? t('tournaments.needCloud') : t('tournaments.createError'), 'error');
    }
  }

  async action(action, matchId, result) {
    try {
      if (action === 'join') await joinTournament(this.selectedId);
      if (action === 'start') await startTournament(this.selectedId);
      if (action === 'report') await reportTournamentMatch(this.selectedId, matchId, result);
      await this.open(this.selectedId);
    } catch (error) {
      const message = error?.code === 'need-players' ? t('tournaments.needPlayers') : error?.code === 'not-admin' ? t('tournaments.notAdmin') : t('tournaments.actionError');
      showToast(message, 'error');
    }
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
