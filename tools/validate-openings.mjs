/**
 * @file tools/validate-openings.mjs
 * @summary Valida que todas las líneas SAN del catálogo de aperturas sean legales.
 * @requires chess.js y src/core/openings.js.
 * @usedBy npm run check:openings y CI.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../vendor/chessjs/chess.js';
import { OPENINGS } from '../src/core/openings.js';

let errors = 0;
const keys = new Map();
for (const opening of OPENINGS) {
  const key = opening.moves.trim().split(/\s+/).join(' ');
  if (keys.has(key)) {
    console.log(`DUPLICADA: ${opening.name} / ${keys.get(key)} -> ${key}`);
    errors += 1;
  }
  keys.set(key, opening.name);
  const chess = new Chess();
  for (const san of opening.moves.trim().split(/\s+/)) {
    let move = null;
    try {
      move = chess.move(san);
    } catch {
      move = null;
    }
    if (!move) {
      console.log(`ILEGAL: ${opening.name} (${opening.eco}) en "${san}" -> ${opening.moves}`);
      errors += 1;
      break;
    }
  }
}
console.log(`${OPENINGS.length} aperturas revisadas, ${errors} errores.`);
process.exit(errors ? 1 : 0);
