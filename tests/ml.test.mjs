// Testes do aprendizado de máquina do app (src/ml): roda no aparelho, sem internet.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { countTokens, tokenize } from '../src/ml/tokenize.ts';

describe('tokenizador', () => {
  test('tira acentos, palavras vazias e números', () => {
    assert.deepEqual(tokenize('Estou com MEDO de 2026').filter((t) => !t.includes('_')), ['medo']);
  });

  test('palavras longas viram radical', () => {
    assert.ok(tokenize('preocupado').includes('preocup'));
  });

  test('pares de palavras vizinhas', () => {
    assert.ok(tokenize('perdi emprego').includes('perdi_empre'));
  });

  test('conta repetições', () => {
    assert.equal(countTokens(['fe', 'fe', 'paz']).get('fe'), 2);
  });
});
