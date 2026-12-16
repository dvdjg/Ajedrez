/**
 * @file src/ui/avatar.js
 * @summary Generador SVG por capas del avatar del perfil (pelo, ojos, ropa, accesorios y fondo).
 * @requires core/profile.js (opciones de avatar).
 * @usedBy ProfileView y HomeView.
 */

const HAIR = {
  short: (c) => `<path d="M17 27c2-10 8-16 15-16s13 6 15 16c-4-4-8-6-15-6s-11 2-15 6z" fill="${c}"/>`,
  long: (c) => `<path d="M15 32c0-13 7-22 17-22s17 9 17 22c0 9-3 17-7 23H22c-4-6-7-14-7-23z" fill="${c}"/><ellipse cx="32" cy="30" rx="14" ry="16" fill="#edb894"/>`,
  curly: (c) => `<path d="M15 28c0-5 3-9 6-9-1-5 3-10 7-8 2-5 9-5 11 0 4-2 8 3 7 8 3 0 6 4 6 9-4-4-8-6-13-6-3-2-7-2-10 0-5 0-10 2-14 6z" fill="${c}"/>`,
  bald: () => '',
  cap: (c) => `<path d="M15 25c2-9 8-14 17-14s15 5 17 14H15z" fill="${c}"/><path d="M44 25h8c1 0 1 3-1 3h-7z" fill="${c}"/>`,
};

const EYES = {
  normal: `<circle cx="24" cy="31" r="2" fill="#241a13"/><circle cx="40" cy="31" r="2" fill="#241a13"/>`,
  happy: `<path d="M21 31c2-3 5-3 7 0M36 31c2-3 5-3 7 0" stroke="#241a13" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  glasses: `<rect x="18" y="28" width="12" height="7" rx="2" fill="none" stroke="#241a13" stroke-width="1.8"/><rect x="34" y="28" width="12" height="7" rx="2" fill="none" stroke="#241a13" stroke-width="1.8"/><path d="M30 31h4" stroke="#241a13" stroke-width="1.8"/><circle cx="24" cy="31.5" r="1.4" fill="#241a13"/><circle cx="40" cy="31.5" r="1.4" fill="#241a13"/>`,
  focused: `<path d="M20 27l8 3M44 27l-8 3" stroke="#241a13" stroke-width="2" stroke-linecap="round"/><circle cx="24" cy="32" r="1.8" fill="#241a13"/><circle cx="40" cy="32" r="1.8" fill="#241a13"/>`,
};

const ACCESSORY = {
  none: '',
  beard: `<path d="M20 38c4 7 8 10 12 10s8-3 12-10c-2 9-6 14-12 14s-10-5-12-14z" fill="#4b3527"/>`,
  mustache: `<path d="M25 39c3-2 5-2 7 0 2-2 4-2 7 0-2 3-5 3-7 2-2 1-5 1-7-2z" fill="#4b3527"/>`,
  headphones: `<path d="M15 32c0-12 7-20 17-20s17 8 17 20" fill="none" stroke="#2e3a33" stroke-width="4" stroke-linecap="round"/><rect x="12" y="28" width="6" height="11" rx="3" fill="#2e3a33"/><rect x="46" y="28" width="6" height="11" rx="3" fill="#2e3a33"/>`,
  medal: `<circle cx="32" cy="48" r="5" fill="#b98a45"/><path d="M29 44l-3-8M35 44l3-8" stroke="#2e5b40" stroke-width="3"/><path d="M40 14l2 4 4 .5-3 3 .8 4-3.8-2-3.8 2 .8-4-3-3 4-.5z" fill="#e0b15c"/>`,
};

export function renderProfileAvatar(avatar = {}) {
  const skin = avatar.skin || '#edb894';
  const bg = avatar.bg || '#e7efe8';
  const hairColor = avatar.hairColor || '#3b2a1d';
  const hair = HAIR[avatar.hair] ?? HAIR.short;
  const eyes = EYES[avatar.eyes] ?? EYES.normal;
  const accessory = ACCESSORY[avatar.accessory] ?? '';
  const shirt = avatar.shirt || '#2e5b40';
  const longHairBack = avatar.hair === 'long' ? hair(hairColor) : '';
  const hairFront = avatar.hair === 'long' ? '' : hair(hairColor);
  return `<svg class="profile-avatar-svg" viewBox="0 0 64 64" role="img" aria-label="Avatar"><circle cx="32" cy="32" r="31" fill="${bg}"/>${longHairBack}<path d="M12 58c3-12 11-18 20-18s17 6 20 18z" fill="${shirt}"/><rect x="27" y="42" width="10" height="8" rx="4" fill="${skin}"/><ellipse cx="32" cy="30" rx="16" ry="18" fill="${skin}"/>${hairFront}${eyes}${accessory}</svg>`;
}
