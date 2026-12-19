import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, isSupportedLanguage } from '../../src/core/i18n/index.js';
import pt from '../../src/core/i18n/pt.js';

test('el portugués de Brasil está registrado y traduce la interfaz principal', () => {
  const language = LANGUAGES.find((item) => item.code === 'pt');
  assert.ok(language);
  assert.equal(language.label, 'Português (Brasil)');
  assert.equal(isSupportedLanguage('pt'), true);
  assert.equal(pt.nav.home, 'Início');
  assert.equal(pt.nav.textSize, 'Tamanho da letra');
  assert.equal(pt.settings.textSizeLabel, 'Tamanho da letra');
  assert.equal(pt.settings.textSizeXLarge, 'Muito grande');
  assert.equal(pt.game.turnWhite, 'Brancas jogam');
  assert.equal(pt.common.white, 'Brancas');
  assert.equal(pt.common.black, 'Pretas');
});
