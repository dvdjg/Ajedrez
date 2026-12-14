/**
 * @file src/core/history.js
 * @summary Catálogo de historia del ajedrez: personajes, época, textos localizados, imágenes y créditos.
 * @requires i18n (los textos viven en history.entries.<id>).
 * @usedBy HistoryView.
 * @see docs/REFERENCIA_CODIGO.md
 */

/**
 * Entradas históricas. Los textos se resuelven con las claves
 * `history.entries.${key}.{role,title,body,fact}` en el diccionario activo.
 * Las imágenes son copias WebP reducidas de Wikimedia Commons; conservan su crédito.
 */
export const HISTORY_ENTRIES = [
  {
    key: 'libroJuegos',
    name: 'Alfonso X · Libro de los juegos',
    years: '1283',
    image: 'assets/history/libro-juegos.webp',
    artist: 'Alfonso X de Castilla y León',
    license: 'Dominio público',
    licenseUrl: '',
    source: 'https://commons.wikimedia.org/wiki/File:Alfonso_LJ_97V.jpg',
    link: 'https://es.wikipedia.org/wiki/Libro_de_los_juegos',
  },
  {
    key: 'morphy',
    name: 'Paul Morphy',
    years: '1837–1884',
    image: 'assets/history/morphy.webp',
    artist: 'Autor desconocido',
    license: 'Dominio público',
    licenseUrl: '',
    source: 'https://commons.wikimedia.org/wiki/File:PaulCharlesMorphy.jpg',
    link: 'https://es.wikipedia.org/wiki/Paul_Morphy',
  },
  {
    key: 'lasker',
    name: 'Emanuel Lasker',
    years: '1868–1941',
    image: 'assets/history/lasker.webp',
    artist: 'Autor desconocido',
    license: 'CC BY-SA 3.0 de',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/de/',
    source: 'https://commons.wikimedia.org/wiki/File:Bundesarchiv_Bild_102-00457,_Emanuel_Lasker.jpg',
    link: 'https://es.wikipedia.org/wiki/Emanuel_Lasker',
  },
  {
    key: 'capablanca',
    name: 'José Raúl Capablanca',
    years: '1888–1942',
    image: 'assets/history/capablanca.webp',
    artist: 'Keystone-France',
    license: 'Dominio público',
    licenseUrl: '',
    source: 'https://commons.wikimedia.org/wiki/File:Jos%C3%A9_Ra%C3%BAl_Capablanca_1931.jpg',
    link: 'https://es.wikipedia.org/wiki/Jos%C3%A9_Ra%C3%BAl_Capablanca',
  },
  {
    key: 'alekhine',
    name: 'Alexander Alekhine',
    years: '1892–1946',
    image: 'assets/history/alekhine.webp',
    artist: 'George Grantham Bain Collection (Library of Congress)',
    license: 'Dominio público',
    licenseUrl: '',
    source: 'https://commons.wikimedia.org/wiki/File:Alexandre_Alekhine_01.jpg',
    link: 'https://es.wikipedia.org/wiki/Alexander_Alekhine',
  },
  {
    key: 'fischer',
    name: 'Bobby Fischer',
    years: '1943–2008',
    image: 'assets/history/fischer.webp',
    artist: 'Bert Verhoeff / Anefo',
    license: 'CC0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'https://commons.wikimedia.org/wiki/File:Bobby_Fischer_1972.jpg',
    link: 'https://es.wikipedia.org/wiki/Bobby_Fischer',
  },
  {
    key: 'kasparov',
    name: 'Garry Kaspárov',
    years: '1963–',
    image: 'assets/history/kasparov.webp',
    artist: 'Fryta 73 / Wikimedia Commons',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/',
    source: 'https://commons.wikimedia.org/wiki/File:Garri_Kasparow_(18776605665)_(cropped)_2.jpg',
    link: 'https://es.wikipedia.org/wiki/Garry_Kasp%C3%A1rov',
  },
  {
    key: 'carlsen',
    name: 'Magnus Carlsen',
    years: '1990–',
    image: 'assets/history/carlsen.webp',
    artist: 'Frans Peeters Photography',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/',
    source: 'https://commons.wikimedia.org/wiki/File:Magnus_Carlsen_Tata_2023_-_71_(cropped_v4).jpg',
    link: 'https://es.wikipedia.org/wiki/Magnus_Carlsen',
  },
];
