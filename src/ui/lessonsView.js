/**
 * @file src/ui/lessonsView.js
 * @summary Lecciones guiadas: tablero, reproducción con pausa, explicaciones, preguntas y evaluación de alternativas.
 * @requires ChessBoard, lessons, coach, Analyst de App, i18n y componentes.
 * @usedBy App.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { buildLessonSteps, getLesson, LESSONS, lessonTitle, moveLabel } from '../core/lessons.js';
import { getSettings } from '../core/settings.js';
import { t } from '../core/i18n/index.js';
import { showToast } from './components.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance, evalTextFromAnalysis } from './render.js';

const AUTOPLAY_MS = 2800;

/** Vista de lecciones guiadas con reproducción pausable y evaluación Stockfish de alternativas. */
export class LessonsView {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screen-lessons');
    this.boardEl = document.getElementById('lessons-board');
    this.listEl = document.getElementById('lessons-list');
    this.titleEl = document.getElementById('lessons-lesson-title');
    this.kindEl = document.getElementById('lessons-lesson-kind');
    this.counterEl = document.getElementById('lessons-counter');
    this.stepEl = document.getElementById('lessons-step-text');
    this.whyEl = document.getElementById('lessons-why-text');
    this.altSelect = document.getElementById('lessons-alt-move');
    this.altButton = document.getElementById('lessons-eval-alt');
    this.altResultEl = document.getElementById('lessons-alt-result');
    this.prevButton = document.getElementById('lessons-prev');
    this.nextButton = document.getElementById('lessons-next');
    this.playButton = document.getElementById('lessons-play');
    this.whyButton = document.getElementById('lessons-why');
    this.listenButton = document.getElementById('lessons-listen');
    this.lessonId = LESSONS[0].id;
    this.stepIndex = 0;
    this.steps = [];
    this.playing = false;
    this.timer = null;
    this.whyOpen = false;
    this.altResult = '';
    this.analyzing = false;
    this.board = new ChessBoard(this.boardEl, {
      interactive: false,
      orientation: 'w',
      showCoordinates: true,
      pieceSet: getSettings().pieceSet,
      animate: true,
    });
    this.applyAppearance();
    this.bind();
  }

  bind() {
    document.getElementById('lessons-back').addEventListener('click', () => this.app.navigateBack());
    this.listEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-lesson-id]');
      if (!button) return;
      this.selectLesson(button.dataset.lessonId);
    });
    this.prevButton.addEventListener('click', () => this.step(-1));
    this.nextButton.addEventListener('click', () => this.step(1));
    this.playButton.addEventListener('click', () => this.togglePlay());
    this.whyButton.addEventListener('click', () => this.showWhy());
    this.listenButton.addEventListener('click', () => this.listen());
    this.altButton.addEventListener('click', () => this.evaluateAlternative());
    this.altSelect.addEventListener('change', () => {
      this.altResult = '';
      this.renderAltResult();
    });
  }

  activate() {
    this.applyAppearance();
    this.rebuild();
    this.renderLessonList();
    this.renderStep(false);
  }

  deactivate() {
    this.pause();
  }

  refresh() {
    this.applyAppearance();
    this.renderStep(false);
  }

  refreshLanguage() {
    this.applyAppearance();
    this.rebuild();
    this.renderLessonList();
    this.renderStep(false);
  }

  refreshAppearance() {
    this.applyAppearance();
  }

  applyAppearance() {
    applyBoardAppearance(this.boardEl, getSettings(), this.board);
  }

  rebuild() {
    const lesson = getLesson(this.lessonId);
    this.steps = buildLessonSteps(lesson);
    this.stepIndex = Math.min(this.stepIndex, Math.max(0, this.steps.length - 1));
  }

  selectLesson(id) {
    this.pause();
    this.lessonId = getLesson(id).id;
    this.stepIndex = 0;
    this.whyOpen = false;
    this.altResult = '';
    this.rebuild();
    this.renderLessonList();
    this.renderStep(true);
  }

  kindKey(lesson) {
    if (lesson.kind === 'defense') return 'lessons.kindDefense';
    if (lesson.kind === 'gambit') return 'lessons.kindGambit';
    return 'lessons.kindOpening';
  }

  renderLessonList() {
    this.listEl.innerHTML = '';
    for (const lesson of LESSONS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `lesson-item${lesson.id === this.lessonId ? ' is-active' : ''}`;
      button.dataset.lessonId = lesson.id;
      const eyebrow = document.createElement('span');
      eyebrow.className = 'lesson-item-eyebrow';
      eyebrow.textContent = t(this.kindKey(lesson));
      const title = document.createElement('strong');
      title.textContent = lessonTitle(lesson);
      const meta = document.createElement('span');
      meta.className = 'lesson-item-meta';
      meta.textContent = t('lessons.movesCount', { count: lesson.moves.length });
      button.append(eyebrow, title, meta);
      this.listEl.append(button);
    }
  }

  renderStep(animate = false) {
    const step = this.steps[this.stepIndex];
    if (!step) return;
    const lesson = getLesson(this.lessonId);
    this.board.setPosition(step.fenAfter, { animate });
    this.board.setLastMove({ from: step.from, to: step.to });
    const probe = new Chess(step.fenAfter);
    if (probe.inCheck()) {
      this.board.setCheck(findKingSquare(probe, probe.turn()));
    } else {
      this.board.setCheck(null);
    }
    this.board.setArrows([]);
    this.titleEl.textContent = lessonTitle(lesson);
    this.kindEl.textContent = t(this.kindKey(lesson));
    this.counterEl.textContent = t('lessons.stepOf', {
      current: this.stepIndex + 1,
      total: this.steps.length,
    });
    this.stepEl.innerHTML = '';
    const badge = document.createElement('span');
    badge.className = 'lesson-move-badge';
    badge.textContent = moveLabel(step.san, step.color, step.ply);
    const text = document.createElement('p');
    text.textContent = step.text;
    this.stepEl.append(badge, text);
    this.whyEl.textContent = step.why;
    this.whyEl.hidden = !this.whyOpen;
    this.whyButton.setAttribute('aria-expanded', String(this.whyOpen));
    this.whyButton.classList.toggle('is-active', this.whyOpen);
    this.prevButton.disabled = this.stepIndex <= 0;
    this.nextButton.disabled = this.stepIndex >= this.steps.length - 1;
    this.renderPlayButton();
    this.renderAlternatives(step);
    this.renderAltResult();
  }

  renderAlternatives(step) {
    this.altSelect.innerHTML = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('lessons.altChoose');
    this.altSelect.append(placeholder);
    for (const san of step.alternatives) {
      const option = document.createElement('option');
      option.value = san;
      option.textContent = san;
      this.altSelect.append(option);
    }
    this.altSelect.disabled = !step.alternatives.length;
    this.altSelect.value = '';
  }

  renderAltResult() {
    this.altResultEl.textContent = this.altResult;
    this.altResultEl.hidden = !this.altResult;
  }

  renderPlayButton() {
    const key = this.playing ? 'lessons.pause' : 'lessons.play';
    const iconId = this.playing ? 'i-pause' : 'i-play';
    this.playButton.innerHTML = `<svg class="ic"><use href="#${iconId}"></use></svg><span>${t(key)}</span>`;
    this.playButton.setAttribute('aria-pressed', String(this.playing));
  }

  step(delta) {
    this.pause();
    const next = this.stepIndex + delta;
    if (next < 0 || next >= this.steps.length) return;
    this.stepIndex = next;
    this.whyOpen = false;
    this.altResult = '';
    this.renderStep(true);
  }

  togglePlay() {
    if (this.playing) {
      this.pause();
      return;
    }
    if (this.stepIndex >= this.steps.length - 1) {
      this.stepIndex = 0;
      this.whyOpen = false;
      this.altResult = '';
      this.renderStep(true);
    }
    this.playing = true;
    this.renderPlayButton();
    this.timer = window.setInterval(() => {
      if (this.stepIndex >= this.steps.length - 1) {
        this.pause();
        return;
      }
      this.stepIndex += 1;
      this.whyOpen = false;
      this.altResult = '';
      this.renderStep(true);
      if (this.stepIndex >= this.steps.length - 1) this.pause();
    }, AUTOPLAY_MS);
  }

  pause() {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
    if (this.playing) {
      this.playing = false;
      this.renderPlayButton();
    }
  }

  showWhy() {
    const step = this.steps[this.stepIndex];
    if (!step) return;
    this.pause();
    this.whyOpen = true;
    this.whyEl.textContent = step.why;
    this.whyEl.hidden = false;
    this.whyButton.setAttribute('aria-expanded', 'true');
    this.whyButton.classList.add('is-active');
    this.app.speak(step.why, { silent: true });
  }

  listen() {
    const step = this.steps[this.stepIndex];
    if (!step) return;
    this.pause();
    this.app.speak(`${step.text} ${step.why}`, { silent: true });
  }

  async evaluateAlternative() {
    const step = this.steps[this.stepIndex];
    const altSan = this.altSelect.value;
    if (!step || !altSan || this.analyzing) return;
    this.pause();
    const lessonId = this.lessonId;
    const stepIndex = this.stepIndex;
    this.analyzing = true;
    this.altButton.disabled = true;
    this.altResult = t('lessons.analyzing');
    this.renderAltResult();
    try {
      const analyst = await this.app.ensureAnalyst();
      const lessonChess = new Chess(step.fenBefore);
      lessonChess.move(step.san);
      const altChess = new Chess(step.fenBefore);
      altChess.move(altSan);
      const [lessonAnalysis, altAnalysis] = await Promise.all([
        analyst.analyze(lessonChess.fen(), { profile: 'game', priority: 7 }),
        analyst.analyze(altChess.fen(), { profile: 'game', priority: 7 }),
      ]);
      if (this.lessonId !== lessonId || this.stepIndex !== stepIndex) return;
      const lessonEval = evalTextFromAnalysis(lessonAnalysis);
      const altEval = evalTextFromAnalysis(altAnalysis);
      const diff = evalForMover(altAnalysis, step.color) - evalForMover(lessonAnalysis, step.color);
      let verdict = 'lessons.altEqual';
      if (diff > 35) verdict = 'lessons.altBetter';
      else if (diff < -35) verdict = 'lessons.altWorse';
      this.altResult = `${t('lessons.altLesson', { san: step.san, eval: lessonEval })} ${t('lessons.altChosen', { san: altSan, eval: altEval })} ${t(verdict)}`;
      this.renderAltResult();
      this.app.speak(this.altResult, { silent: true });
    } catch (error) {
      console.error(error);
      if (this.lessonId === lessonId && this.stepIndex === stepIndex) {
        this.altResult = t('lessons.error');
        this.renderAltResult();
        showToast(t('lessons.error'), 'error');
      }
    } finally {
      this.analyzing = false;
      this.altButton.disabled = false;
    }
  }
}

function evalForMover(analysis, color) {
  const white = Number.isFinite(analysis?.mateForWhite)
    ? (analysis.mateForWhite > 0 ? 1 : -1) * (100000 - Math.abs(analysis.mateForWhite) * 100)
    : (analysis?.scoreWhiteCp ?? 0);
  return color === 'w' ? white : -white;
}

function findKingSquare(chess, color) {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell?.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}
