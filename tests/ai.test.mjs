// Partes da IA que não dependem de internet: cache das respostas e leitura do JSON.
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { clearCache, getCached, hashKey, setCached } from '../src/ai/cache.ts';

describe('cache das respostas da IA', () => {
  beforeEach(() => clearCache());

  test('mesmo texto, mesma chave; texto diferente, chave diferente', () => {
    assert.equal(hashKey('fé'), hashKey('fé'));
    assert.notEqual(hashKey('fé'), hashKey('fe'));
  });

  test('a chave não carrega o texto', () => {
    assert.doesNotMatch(hashKey('segredo da anotação'), /segredo/);
  });

  test('guarda e devolve', () => {
    setCached('a', 'resposta');
    assert.equal(getCached('a'), 'resposta');
  });

  test('expira depois de meia hora', () => {
    setCached('a', 'resposta', 0);
    assert.equal(getCached('a', 31 * 60 * 1000), null);
  });

  test('guarda só as últimas 30', () => {
    for (let i = 0; i < 35; i += 1) setCached(`k${i}`, 'v');
    assert.equal(getCached('k0'), null);
    assert.equal(getCached('k34'), 'v');
  });

  test('a usada agora não sai primeiro', () => {
    for (let i = 0; i < 30; i += 1) setCached(`k${i}`, 'v');
    getCached('k0');
    setCached('novo', 'v');
    assert.equal(getCached('k0'), 'v');
    assert.equal(getCached('k1'), null);
  });
});
