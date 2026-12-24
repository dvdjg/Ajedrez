/**
 * @file src/ui/streamExport.js
 * @summary Exporta escenas del Modo emisión a PNG y secuencias fantasma a vídeo WebM.
 * @requires DOM canvas, MediaRecorder opcional y assets de piezas.
 * @usedBy StreamView.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

import { displayFen } from '../core/streamStudio.js';
import { pieceAssetName } from '../core/settings.js';

const PIECE_BASE = new URL('../../assets/pieces/', import.meta.url);
const imageCache = new Map();

function loadImage(url) {
  if (!imageCache.has(url)) {
    imageCache.set(url, new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    }));
  }
  return imageCache.get(url);
}

function safeName(value) {
  return String(value || 'escena-emision').replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'escena-emision';
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function visualCell(square, orientation) {
  const file = 'abcdefgh'.indexOf(square[0]);
  const rank = Number(square[1]);
  const rowFromTop = 8 - rank;
  if (orientation === 'b') return { col: 7 - file, row: 7 - rowFromTop, file, rank };
  return { col: file, row: rowFromTop, file, rank };
}

function parsePieces(fen) {
  const pieces = [];
  const rows = String(fen ?? '').split(' ')[0].split('/');
  for (let row = 0; row < 8 && row < rows.length; row += 1) {
    let file = 0;
    for (const char of rows[row]) {
      if (/\d/.test(char)) {
        file += Number(char);
      } else {
        const color = char === char.toUpperCase() ? 'w' : 'b';
        pieces.push({ square: `abcdefgh`[file] + String(8 - row), code: `${color}${char.toUpperCase()}` });
        file += 1;
      }
    }
  }
  return pieces;
}

function screenPoint(x, y, orientation, cell) {
  const px = orientation === 'b' ? 8 - Number(x) : Number(x);
  const py = orientation === 'b' ? 8 - Number(y) : Number(y);
  return { x: px * cell, y: py * cell };
}

function itemScreenPoint(item, fallbackSquare, orientation, cell, xKey = 'x1', yKey = 'y1') {
  if (Number.isFinite(Number(item?.[xKey])) && Number.isFinite(Number(item?.[yKey]))) {
    return screenPoint(item[xKey], item[yKey], orientation, cell);
  }
  const point = visualCell(fallbackSquare, orientation);
  return { x: (point.col + 0.5) * cell, y: (point.row + 0.5) * cell };
}

function arrowGeometry(from, to, cell) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < cell * 0.1) return null;
  const ux = dx / length;
  const uy = dy / length;
  const margin = Math.min(cell * 0.24, length * 0.18);
  const head = Math.min(cell * 0.26, length * 0.35);
  const headWidth = Math.min(cell * 0.18, head * 0.7);
  const endX = to.x - ux * margin;
  const endY = to.y - uy * margin;
  const baseX = endX - ux * head;
  const baseY = endY - uy * head;
  return {
    startX: from.x + ux * margin,
    startY: from.y + uy * margin,
    endX,
    endY,
    baseX,
    baseY,
    leftX: baseX - uy * headWidth,
    leftY: baseY + ux * headWidth,
    rightX: baseX + uy * headWidth,
    rightY: baseY - ux * headWidth,
    ux,
    uy,
  };
}

function drawArrow(ctx, arrow, orientation, cell) {
  const from = itemScreenPoint(arrow, arrow.from, orientation, cell);
  const to = itemScreenPoint(arrow, arrow.to, orientation, cell, 'x2', 'y2');
  const geo = arrowGeometry(from, to, cell);
  if (!geo) return;
  ctx.save();
  ctx.globalAlpha = arrow.opacity ?? 0.68;
  ctx.strokeStyle = arrow.color;
  ctx.fillStyle = arrow.color;
  ctx.lineWidth = Math.max(2, (arrow.width ?? 0.09) * cell);
  ctx.lineCap = 'round';
  if (arrow.dashed) ctx.setLineDash([cell * 0.16, cell * 0.11]);
  ctx.beginPath();
  ctx.moveTo(geo.startX, geo.startY);
  ctx.lineTo(geo.baseX, geo.baseY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(geo.endX, geo.endY);
  ctx.lineTo(geo.leftX, geo.leftY);
  ctx.lineTo(geo.rightX, geo.rightY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawShapes(ctx, state, cell) {
  const orientation = state.orientation === 'b' ? 'b' : 'w';
  for (const arrow of state.arrows ?? []) drawArrow(ctx, arrow, orientation, cell);
  for (const shape of state.shapes ?? []) {
    ctx.save();
    ctx.globalAlpha = shape.opacity ?? 0.82;
    ctx.strokeStyle = shape.color;
    ctx.fillStyle = shape.color;
    ctx.lineWidth = Math.max(2, (shape.width ?? 0.065) * cell);
    if (shape.kind === 'circle') {
      const a = itemScreenPoint(shape, shape.square, orientation, cell);
      const b = itemScreenPoint(shape, shape.square, orientation, cell, 'x2', 'y2');
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      if (rx < 1 || ry < 1) { ctx.restore(); continue; }
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = `${shape.color}22`;
      ctx.fill();
      ctx.stroke();
    } else if (shape.kind === 'box') {
      const a = itemScreenPoint(shape, shape.square, orientation, cell);
      const b = itemScreenPoint(shape, shape.square, orientation, cell, 'x2', 'y2');
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const width = Math.abs(b.x - a.x);
      const height = Math.abs(b.y - a.y);
      if (width < 1 || height < 1) { ctx.restore(); continue; }
      const radius = Math.min(cell * 0.08, Math.min(width, height) * 0.18);
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, radius);
      ctx.fillStyle = `${shape.color}1f`;
      ctx.fill();
      ctx.stroke();
    } else if (shape.kind === 'line') {
      const a = itemScreenPoint(shape, shape.square, orientation, cell);
      const b = itemScreenPoint(shape, shape.to, orientation, cell, 'x2', 'y2');
      ctx.setLineDash([cell * 0.16, cell * 0.12]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (shape.kind === 'stroke') {
      const points = (shape.points ?? []).map((point) => screenPoint(point.x, point.y, orientation, cell));
      if (points.length < 2) { ctx.restore(); continue; }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let index = 1; index < points.length; index += 1) ctx.lineTo(points[index].x, points[index].y);
      ctx.stroke();
    } else if (shape.kind === 'text') {
      const center = itemScreenPoint(shape, shape.square, orientation, cell);
      ctx.font = `700 ${Math.round(cell * 0.17)}px Inter, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const text = shape.text.slice(0, 40);
      const metrics = ctx.measureText(text);
      const width = Math.min(cell * 2.2, metrics.width + cell * 0.24);
      const height = cell * 0.36;
      const left = Math.min(cell * 7.92 - width, Math.max(cell * 0.08, center.x - width / 2));
      const top = Math.min(cell * 7.92 - height, Math.max(cell * 0.08, center.y - height / 2));
      ctx.fillStyle = 'rgba(10, 16, 12, 0.78)';
      ctx.beginPath();
      ctx.roundRect(left, top, width, height, cell * 0.08);
      ctx.fill();
      ctx.fillStyle = shape.color;
      ctx.fillText(text, left + width / 2, top + height / 2 + 1, width - cell * 0.12);
    }
    ctx.restore();
  }
}

/** Dibuja una escena completa en un canvas existente. */
export async function drawSceneToCanvas(canvas, state, size = 1024) {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cell = size / 8;
  const board = state.board || {};
  const light = board.light || '#ebecd0';
  const dark = board.dark || '#779556';
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const actualFile = state.orientation === 'b' ? 7 - col : col;
      const actualRank = state.orientation === 'b' ? row + 1 : 8 - row;
      ctx.fillStyle = (actualFile + actualRank) % 2 === 0 ? light : dark;
      ctx.fillRect(col * cell, row * cell, cell + 0.5, cell + 0.5);
    }
  }
  const pieces = parsePieces(displayFen(state));
  const pieceSet = board.pieceSet || 'merida';
  const images = await Promise.all(pieces.map((item) => loadImage(new URL(pieceAssetName(pieceSet, item.code), PIECE_BASE).href)));
  ctx.save();
  ctx.globalAlpha = state.ghostIndex > 0 ? 0.78 : 1;
  pieces.forEach((item, index) => {
    const img = images[index];
    if (!img) return;
    const point = visualCell(item.square, state.orientation === 'b' ? 'b' : 'w');
    const padding = cell * 0.03;
    ctx.drawImage(img, point.col * cell + padding, point.row * cell + padding, cell - padding * 2, cell - padding * 2);
  });
  ctx.restore();
  if (state.stage?.showCoords !== false) {
    ctx.save();
    ctx.font = `700 ${Math.max(9, Math.round(cell * 0.11))}px Inter, "Segoe UI", sans-serif`;
    ctx.textBaseline = 'middle';
    const oriented = state.orientation === 'b';
    for (let i = 0; i < 8; i += 1) {
      const fileLetter = oriented ? 'abcdefgh'[7 - i] : 'abcdefgh'[i];
      const rankNumber = oriented ? i + 1 : 8 - i;
      const fileIndex = 'abcdefgh'.indexOf(fileLetter);
      const bottomRank = oriented ? 8 : 1;
      const rankTileLight = (fileIndex + bottomRank) % 2 === 0;
      ctx.fillStyle = rankTileLight ? dark : light;
      ctx.textAlign = 'right';
      ctx.fillText(fileLetter, i * cell + cell * 0.92, 7 * cell + cell * 0.9);
      const fileIndexLeft = oriented ? 7 : 0;
      const rankTileDark = (fileIndexLeft + rankNumber) % 2 === 0;
      ctx.fillStyle = rankTileDark ? light : dark;
      ctx.textAlign = 'left';
      ctx.fillText(String(rankNumber), cell * 0.07, i * cell + cell * 0.1);
    }
    ctx.restore();
  }
  if (!state.overlayHidden) drawShapes(ctx, state, cell);
  return canvas;
}

/** Genera y descarga una imagen PNG de la posición anotada. */
export async function exportScenePng(state, filename = 'escena-emision') {
  const canvas = document.createElement('canvas');
  await drawSceneToCanvas(canvas, state, 1024);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('png-failed');
  downloadBlob(blob, `${safeName(filename)}.png`);
  return blob;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Graba una secuencia fantasma (o la escena actual) como vídeo WebM usando canvas.captureStream. */
export async function exportSceneWebM(state, filename = 'escena-emision', { onProgress = null } = {}) {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('webm-unsupported');
  }
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) => MediaRecorder.isTypeSupported?.(type)) ?? '';
  const canvas = document.createElement('canvas');
  await drawSceneToCanvas(canvas, state, 768);
  const stream = canvas.captureStream(12);
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  const stopped = new Promise((resolve) => {
    recorder.addEventListener('stop', resolve, { once: true });
  });
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data?.size) chunks.push(event.data);
  });
  recorder.start(100);
  const total = state.ghostMoves.length;
  const steps = total > 0 ? Array.from({ length: total + 1 }, (_, index) => index) : [state.ghostIndex];
  const stepMs = Math.max(520, Math.min(900, Math.round((state.effect?.duration || 700))));
  for (let index = 0; index < steps.length; index += 1) {
    const next = { ...state, ghostIndex: steps[index] };
    await drawSceneToCanvas(canvas, next, 768);
    onProgress?.(index + 1, steps.length);
    await wait(stepMs);
  }
  recorder.stop();
  await stopped;
  const blob = new Blob(chunks, { type: mime || 'video/webm' });
  if (!blob.size) throw new Error('webm-empty');
  downloadBlob(blob, `${safeName(filename)}.webm`);
  return blob;
}
