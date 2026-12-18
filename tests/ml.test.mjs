// Testes do aprendizado de máquina do app (src/ml): roda no aparelho, sem internet.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { countTokens, tokenize } from '../src/ml/tokenize.ts';
import { themes } from '../src/suggest/themes.ts';
import { themeExamples } from '../src/ml/examples.ts';
import { guessThemes, trainThemeModel } from '../src/ml/themeModel.ts';
import { emptyModel, learn, parseModel, predict, serializeModel } from '../src/ml/naiveBayes.ts';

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

  test('palavras como "constructor" não quebram as contas', () => {
    const [first] = predict(trained(), ['constructor', 'tostring', ...tokenize('medo')]);
    assert.equal(first.label, 'medo');
    assert.ok(Number.isFinite(first.probability));
  });

  test('aprende aos poucos', () => {
    const model = trained();
    learn(model, tokenize('ansiedade nervoso'), 'ansiedade', 3);
    assert.equal(predict(model, tokenize('nervoso'))[0].label, 'ansiedade');
  });
});

describe('modelo guardado', () => {
  test('ida e volta mantém as previsões', () => {
    const model = emptyModel();
    learn(model, tokenize('medo pavor'), 'medo');
    learn(model, tokenize('alegria feliz'), 'alegria');
    const back = parseModel(serializeModel(model));
    assert.equal(predict(back, tokenize('pavor'))[0].label, 'medo');
  });

  test('texto estragado vira null', () => {
    assert.equal(parseModel('{nada'), null);
    assert.equal(parseModel(''), null);
    assert.equal(parseModel(null), null);
  });

  test('números adulterados são recusados', () => {
    assert.equal(parseModel(JSON.stringify({ docs: { a: -1 }, counts: {}, totals: {}, vocab: {} })), null);
    assert.equal(parseModel(JSON.stringify({ docs: { a: 'x' }, counts: {}, totals: {}, vocab: {} })), null);
    assert.equal(parseModel(JSON.stringify({ docs: {}, counts: [], totals: {}, vocab: {} })), null);
  });

  test('rótulo __proto__ não contamina objetos', () => {
    const raw = '{"docs":{"__proto__":1},"counts":{"__proto__":{"x":1}},"totals":{"__proto__":1},"vocab":{"x":true}}';
    parseModel(raw);
    assert.equal({}.x, undefined);
  });
});

describe('modelo de temas', () => {
  const model = trainThemeModel(themes, themeExamples);
  const top = (text) => guessThemes(model, text)[0]?.theme;

  test('toda frase de exemplo é de um tema que existe', () => {
    const names = new Set(themes.map((t) => t.name));
    assert.deepEqual(Object.keys(themeExamples).filter((k) => !names.has(k)), []);
  });

  test('todo tema tem frases de exemplo', () => {
    assert.deepEqual(themes.filter((t) => !(themeExamples[t.name]?.length >= 3)).map((t) => t.name), []);
  });

  test('entende frases que não estão nos exemplos', () => {
    assert.equal(top('perdi meu emprego e não sei como vou pagar o aluguel'), 'Trabalho, dinheiro e provisão');
    assert.equal(top('quero voltar para a casa do Pai, fiquei longe muito tempo'), 'Restauração e volta para Deus');
    assert.equal(top('minha cabeça não para de pensar nas dívidas do cartão'), 'Ansiedade e preocupação');
  });

  test('assunto fora da Bíblia não dá palpite', () => {
    assert.deepEqual(guessThemes(model, 'computador novo'), []);
  });

  test('acerta a maioria dos próprios exemplos', () => {
    const all = Object.entries(themeExamples).flatMap(([theme, list]) => list.map((s) => [theme, s]));
    const hits = all.filter(([theme, s]) => top(s) === theme).length;
    assert.ok(hits / all.length >= 0.8, `acertou ${hits} de ${all.length}`);
  });
});
