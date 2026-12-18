// Testes do aprendizado de máquina do app (src/ml): roda no aparelho, sem internet.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { countTokens, tokenize } from '../src/ml/tokenize.ts';
import { emptyModel, learn, predict } from '../src/ml/naiveBayes.ts';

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

describe('Naive Bayes', () => {
  const trained = () => {
    const model = emptyModel();
    learn(model, tokenize('medo pavor assustado temor'), 'medo');
    learn(model, tokenize('alegria feliz contente jubilo'), 'alegria');
    return model;
  };

  test('acerta o rótulo de um texto parecido', () => {
    assert.equal(predict(trained(), tokenize('estou com medo e assustado'))[0].label, 'medo');
  });

  test('probabilidades somam 1', () => {
    const sum = predict(trained(), tokenize('feliz')).reduce((n, p) => n + p.probability, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9);
  });

  test('sem palavra conhecida não chuta', () => {
    assert.deepEqual(predict(trained(), tokenize('computador')), []);
  });

  test('modelo vazio não chuta', () => {
    assert.deepEqual(predict(emptyModel(), tokenize('medo')), []);
  });

  test('aprende aos poucos', () => {
    const model = trained();
    learn(model, tokenize('ansiedade nervoso'), 'ansiedade', 3);
    assert.equal(predict(model, tokenize('nervoso'))[0].label, 'ansiedade');
  });
});
