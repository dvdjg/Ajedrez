/**
 * @file src/core/levels.js
 * @summary Catálogo de niveles de Stockfish y controles de tiempo.
 * @requires Ninguno.
 * @usedBy Game, HomeView, GameView y App.
 * @see docs/REFERENCIA_CODIGO.md
 */

export const LEVELS = [
  { id: 'aprendiz', skill: 0, movetime: 150, elo: '~800' },
  { id: 'principiante', skill: 2, movetime: 250, elo: '~1100' },
  { id: 'aficionado', skill: 5, movetime: 350, elo: '~1400' },
  { id: 'intermedio', skill: 8, movetime: 500, elo: '~1700' },
  { id: 'avanzado', skill: 11, movetime: 750, elo: '~2000' },
  { id: 'experto', skill: 14, movetime: 950, elo: '~2300' },
  { id: 'maestro', skill: 17, movetime: 1200, elo: '~2600' },
  { id: 'gran-maestro', skill: 20, movetime: 1600, elo: '2800+' },
];

export const DEFAULT_LEVEL_ID = 'intermedio';

export function getLevel(levelId) {
  return LEVELS.find((level) => level.id === levelId) ?? LEVELS.find((level) => level.id === DEFAULT_LEVEL_ID);
}

export const TIME_CONTROLS = [
  { id: 'none', label: '∞', detailKey: 'time.noneDetail', initial: null, increment: 0 },
  { id: '3-2', label: '3 + 2', detailKey: 'time.blitz', initial: 180, increment: 2 },
  { id: '5-0', label: '5 + 0', detailKey: 'time.blitz', initial: 300, increment: 0 },
  { id: '10-0', label: '10 + 0', detailKey: 'time.rapid', initial: 600, increment: 0 },
  { id: '15-10', label: '15 + 10', detailKey: 'time.classical', initial: 900, increment: 10 },
  { id: '30-0', label: '30 + 0', detailKey: 'time.long', initial: 1800, increment: 0 },
];

export const DEFAULT_TIME_CONTROL_ID = 'none';

export function getTimeControl(id) {
  return TIME_CONTROLS.find((time) => time.id === id) ?? TIME_CONTROLS[0];
}
