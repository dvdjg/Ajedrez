/**
 * @file src/core/tutors.js
 * @summary Catálogo de perfiles de tutor y claves i18n asociadas.
 * @requires Ninguno.
 * @usedBy Game, HomeView, GameView y coach.js.
 * @see docs/REFERENCIA_CODIGO.md
 */

export const TUTORS = [
  {
    id: 'balanced',
    icon: 'graduation',
    bookChance: 0.72,
  },
  {
    id: 'tactical',
    icon: 'swords',
    bookChance: 0.62,
  },
  {
    id: 'positional',
    icon: 'target',
    bookChance: 0.7,
  },
  {
    id: 'openings',
    icon: 'book',
    bookChance: 0.94,
  },
  {
    id: 'endgames',
    icon: 'flag-check',
    bookChance: 0.66,
  },
];

export const DEFAULT_TUTOR = 'balanced';

export function getTutor(tutorId) {
  return TUTORS.find((tutor) => tutor.id === tutorId) ?? TUTORS[0];
}

export function tutorNameKey(tutorId) {
  return `tutors.${getTutor(tutorId).id}.name`;
}

export function tutorDescriptionKey(tutorId) {
  return `tutors.${getTutor(tutorId).id}.description`;
}
