/**
 * @file src/ui/evalGraph.js
 * @summary Dibuja la gráfica de evaluación Stockfish de una partida en un canvas.
 * @requires DOM, variables CSS de tema y evaluaciones del Analyst.
 * @usedBy AnalysisView y GameView.
 * @see docs/REFERENCIA_CODIGO.md
 */

function clampEval(cp, mate) {
  if (Number.isFinite(mate)) return mate > 0 ? 700 : -700;
  return Math.max(-700, Math.min(700, cp ?? 0));
}

/**
 * Dibuja la curva de evaluación y los errores graves de una línea temporal.
 * @param {HTMLCanvasElement|null} canvas
 * @param {{analyses?: Array, qualities?: Array, activeIndex?: number, emptyEl?: HTMLElement|null, height?: number}} options
 */
export function drawEvaluationGraph(canvas, {
  analyses = [],
  qualities = [],
  activeIndex = -1,
  emptyEl = null,
  height = 104,
} = {}) {
  if (!canvas) return;
  const parent = canvas.parentElement;
  const width = Math.max(0, parent.clientWidth - 28);
  if (!width) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const styles = getComputedStyle(document.documentElement);
  const accent = styles.getPropertyValue('--accent').trim() || '#2e5b40';
  const danger = styles.getPropertyValue('--danger').trim() || '#b14838';
  const line = styles.getPropertyValue('--line').trim() || '#e5ded0';
  const muted = styles.getPropertyValue('--muted').trim() || '#78837c';
  const mid = height / 2;
  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < 4; i += 1) {
    const y = (height / 4) * i;
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();
  const points = [];
  const total = analyses.length;
  for (let index = 0; index < total; index += 1) {
    const analysis = analyses[index];
    if (!analysis) continue;
    const cp = clampEval(analysis.scoreWhiteCp, analysis.mateForWhite);
    const x = total > 1 ? (index / (total - 1)) * width : width / 2;
    const y = mid - (cp / 700) * (mid - 8);
    points.push({ index, x, y: Math.max(4, Math.min(height - 4, y)) });
  }
  if (!points.length) {
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, 'rgba(46, 91, 64, 0.2)');
  gradient.addColorStop(0.5, 'rgba(46, 91, 64, 0.04)');
  gradient.addColorStop(1, 'rgba(46, 91, 64, 0)');
  ctx.beginPath();
  ctx.moveTo(points[0].x, mid);
  for (const point of points) ctx.lineTo(point.x, point.y);
  ctx.lineTo(points[points.length - 1].x, mid);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  for (let index = 0; index < qualities.length; index += 1) {
    const quality = qualities[index];
    if (!quality || !['mistake', 'blunder'].includes(quality.key)) continue;
    const x = total > 1 ? ((index + 1) / (total - 1)) * width : width / 2;
    ctx.fillStyle = danger;
    ctx.beginPath();
    ctx.arc(x, height - 6, quality.key === 'blunder' ? 3.2 : 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
  const currentPoint = points.find((point) => point.index === activeIndex);
  if (currentPoint) {
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(currentPoint.x + 0.5, 0);
    ctx.lineTo(currentPoint.x + 0.5, height);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(currentPoint.x, currentPoint.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
