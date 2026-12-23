// Testes do aprendizado de máquina do app (src/ml): roda no aparelho, sem internet.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { countTokens, tokenize } from '../src/ml/tokenize.ts';
import { themes } from '../src/suggest/themes.ts';
import { themeExamples } from '../src/ml/examples.ts';
import { guessThemes, personalize, trainThemeModel } from '../src/ml/themeModel.ts';
import { emptyFeedback, MAX_EXAMPLES, MAX_VERSES, parseFeedback, preference, serializeFeedback, recordPicked, recordShown } from '../src/ml/feedback.ts';
import { topicsOfNotes } from '../src/ml/insights.ts';
import { buildIndex, findSimilar } from '../src/ml/similar.ts';
import { detectIntent, INTENT_EXAMPLES, INTENT_GUIDANCE, INTENT_LABEL, predictIntent, trainIntentModel } from '../src/ml/intent.ts';
import { rankGroups, rankItems, rankThemeGroups, verseKey } from '../src/ml/rank.ts';
import { cloneModel, emptyModel, learn, parseModel, predict, serializeModel } from '../src/ml/naiveBayes.ts';

describe('tokenizador', () => {
  test('tira acentos, palavras vazias e números', () => {
    const tokens = tokenize('Estou com MEDO de 2026');
    assert.ok(tokens.includes('medo'));
    assert.ok(!tokens.some((t) => t.includes('estou') || t.includes('2026')));
  });

  test('palavras de hoje ganham as palavras da Bíblia', () => {
    assert.ok(tokenize('dinheiro').includes('riquez'));
  });

  test('prefixo pega variações da mesma palavra', () => {
    assert.ok(tokenize('discutimos').includes('discu~'));
    assert.ok(tokenize('discussão').includes('discu~'));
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

  test('cópia não mexe no original', () => {
    const model = trained();
    const copy = cloneModel(model);
    learn(copy, tokenize('nervoso'), 'medo');
    assert.equal(model.vocab.nervoso, undefined);
    assert.equal(Object.getPrototypeOf(copy.counts.medo), null);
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
    // Dívida também é dinheiro: basta a ansiedade estar entre os 2 primeiros palpites.
    const debts = guessThemes(model, 'minha cabeça não para de pensar nas dívidas do cartão', { max: 2, minProbability: 0 });
    assert.ok(debts.some((g) => g.theme === 'Ansiedade e preocupação'));
  });

  test('assunto fora da Bíblia não dá palpite', () => {
    assert.deepEqual(guessThemes(model, 'computador novo'), []);
  });

  test('generaliza: acerta frases fora do treino (validação cruzada)', () => {
    const all = Object.entries(themeExamples).flatMap(([theme, list]) => list.map((s) => [theme, s]));
    let hits = 0;
    for (const [theme, sentence] of all) {
      const examples = { ...themeExamples, [theme]: themeExamples[theme].filter((s) => s !== sentence) };
      const guess = guessThemes(trainThemeModel(themes, examples), sentence, { minProbability: 0, minTokens: 1 });
      if (guess.some((g) => g.theme === theme)) hits += 1;
    }
    // Piso de qualidade: entre os 3 primeiros palpites (hoje ~60%; o acaso daria 6%).
    assert.ok(hits / all.length >= 0.58, `acertou ${hits} de ${all.length}`);
  });

  test('generaliza: o 1º palpite acerta perto da metade', () => {
    const all = Object.entries(themeExamples).flatMap(([theme, list]) => list.map((s) => [theme, s]));
    let hits = 0;
    for (const [theme, sentence] of all) {
      const examples = { ...themeExamples, [theme]: themeExamples[theme].filter((s) => s !== sentence) };
      const [first] = guessThemes(trainThemeModel(themes, examples), sentence, { minProbability: 0, minTokens: 1 });
      if (first?.theme === theme) hits += 1;
    }
    // Hoje ~48% (o acaso daria 2%).
    assert.ok(hits / all.length >= 0.45, `acertou ${hits} de ${all.length}`);
  });

  test('acerta a maioria dos próprios exemplos', () => {
    const all = Object.entries(themeExamples).flatMap(([theme, list]) => list.map((s) => [theme, s]));
    const hits = all.filter(([theme, s]) => top(s) === theme).length;
    assert.ok(hits / all.length >= 0.8, `acertou ${hits} de ${all.length}`);
  });
});

describe('retorno da pessoa', () => {
  test('sem histórico, todos empatam', () => {
    assert.equal(preference(undefined), preference({ shown: 0, picked: 0 }));
  });

  test('inserido sobe, ignorado desce', () => {
    const state = emptyFeedback();
    recordShown(state, ['Fp:4:6', 'Sl:23:1']);
    recordShown(state, ['Fp:4:6', 'Sl:23:1']);
    recordPicked(state, 'Fp:4:6');
    assert.ok(preference(state.verses['Fp:4:6']) > preference(undefined));
    assert.ok(preference(state.verses['Sl:23:1']) < preference(undefined));
  });

  test('o mesmo versículo repetido conta uma vez por vez', () => {
    const state = emptyFeedback();
    recordShown(state, ['Jo:3:16', 'Jo:3:16']);
    assert.equal(state.verses['Jo:3:16'].shown, 1);
  });

  test('guarda o exemplo só com tema e atributos', () => {
    const state = emptyFeedback();
    recordPicked(state, 'Fp:4:6', 'Medo', ['medo']);
    recordPicked(state, 'Fp:4:6', undefined, ['medo']);
    assert.deepEqual(state.examples, [{ tokens: ['medo'], theme: 'Medo' }]);
  });

  test('registro não cresce sem fim', () => {
    const state = emptyFeedback();
    for (let i = 0; i < MAX_VERSES + 50; i += 1) recordShown(state, [`v${i}`]);
    for (let i = 0; i < MAX_EXAMPLES + 50; i += 1) recordPicked(state, 'x', 'Medo', ['medo']);
    assert.ok(Object.keys(state.verses).length <= MAX_VERSES);
    assert.equal(state.examples.length, MAX_EXAMPLES);
  });
});

describe('registro guardado', () => {
  test('ida e volta', () => {
    const state = emptyFeedback();
    recordShown(state, ['Jo:3:16']);
    recordPicked(state, 'Jo:3:16', 'Amor', ['amor']);
    const back = parseFeedback(serializeFeedback(state));
    assert.deepEqual(back.verses['Jo:3:16'], { shown: 1, picked: 1 });
    assert.deepEqual(back.examples, [{ tokens: ['amor'], theme: 'Amor' }]);
  });

  test('estragado vira registro vazio', () => {
    assert.deepEqual(Object.keys(parseFeedback('{x').verses), []);
    assert.deepEqual(parseFeedback(null).examples, []);
  });

  test('partes adulteradas saem, o resto fica', () => {
    const raw = JSON.stringify({
      verses: { a: { shown: 2, picked: 1 }, b: { shown: -1, picked: 0 }, c: 'x' },
      examples: [{ tokens: ['fe'], theme: 'Fé e dúvida' }, { tokens: [1], theme: 'x' }, null],
    });
    const back = parseFeedback(raw);
    assert.deepEqual(Object.keys(back.verses), ['a']);
    assert.equal(back.examples.length, 1);
  });
});

describe('modelo da pessoa', () => {
  const base = trainThemeModel(themes, themeExamples);

  test('aprende o jeito de escrever da pessoa', () => {
    const text = 'a luta no trabalho com o supervisor';
    const examples = Array.from({ length: 4 }, () => ({ tokens: tokenize(text), theme: 'Proteção e batalha espiritual' }));
    const mine = personalize(base, examples);
    assert.equal(guessThemes(mine, text)[0]?.theme, 'Proteção e batalha espiritual');
  });

  test('não mexe no modelo base', () => {
    const before = base.docs['Medo'];
    personalize(base, [{ tokens: ['medo'], theme: 'Medo' }]);
    assert.equal(base.docs['Medo'], before);
  });

  test('tema que não existe mais é ignorado', () => {
    const mine = personalize(base, [{ tokens: ['abc'], theme: 'Tema antigo' }]);
    assert.equal(mine.docs['Tema antigo'], undefined);
  });
});

describe('ordem pelo gosto da pessoa', () => {
  const v = (book, chapter, verse) => ({ verse: { book_abbrev: book, chapter, verse } });

  test('chave do versículo', () => {
    assert.equal(verseKey({ book_abbrev: 'Fp', chapter: 4, verse: 6 }), 'Fp:4:6');
  });

  test('sem histórico mantém a ordem', () => {
    const items = [v('Sl', 23, 1), v('Fp', 4, 6), v('Jo', 3, 16)];
    assert.deepEqual(rankItems(items, emptyFeedback()), items);
  });

  test('o que a pessoa insere sobe', () => {
    const state = emptyFeedback();
    recordShown(state, ['Sl:23:1', 'Fp:4:6']);
    recordPicked(state, 'Fp:4:6');
    const ranked = rankItems([v('Sl', 23, 1), v('Fp', 4, 6)], state);
    assert.equal(verseKey(ranked[0].verse), 'Fp:4:6');
  });

  test('grupos continuam na mesma ordem', () => {
    const groups = [{ key: 'a', items: [v('Sl', 23, 1)] }, { key: 'b', items: [v('Fp', 4, 6)] }];
    assert.deepEqual(rankGroups(groups, emptyFeedback()).map((g) => g.key), ['a', 'b']);
  });
});

describe('tipo da anotação', () => {
  test('reconhece cada tipo em frases novas', () => {
    assert.equal(detectIntent('vou pregar sábado sobre Davi e Golias'), 'sermao');
    assert.equal(detectIntent('orem pelo meu primo que está no hospital'), 'oracao');
    assert.equal(detectIntent('hoje no meu devocional li Salmos 23'), 'devocional');
    assert.equal(detectIntent('vamos estudar o livro de Atos e o contexto'), 'estudo');
    assert.equal(detectIntent('músicas para o louvor de quinta'), 'louvor');
    assert.equal(detectIntent('Deus me curou e quero testemunhar'), 'testemunho');
  });

  test('generaliza: acerta frases fora do treino (validação cruzada)', () => {
    const all = Object.entries(INTENT_EXAMPLES).flatMap(([intent, list]) => list.map((s) => [intent, s]));
    let hits = 0;
    for (const [intent, sentence] of all) {
      const examples = { ...INTENT_EXAMPLES, [intent]: INTENT_EXAMPLES[intent].filter((s) => s !== sentence) };
      if (predictIntent(trainIntentModel(examples), sentence) === intent) hits += 1;
    }
    // Seis tipos: o acaso daria 17%; com as palavras-gatilho, hoje ~75%.
    assert.ok(hits / all.length >= 0.7, `acertou ${hits} de ${all.length}`);
  });

  test('todo tipo tem rótulo e orientação para a IA', () => {
    assert.deepEqual(Object.keys(INTENT_LABEL).sort(), Object.keys(INTENT_GUIDANCE).sort());
  });

  test('texto sem pista não tem tipo', () => {
    assert.equal(detectIntent('fui ao mercado'), null);
    assert.equal(detectIntent(''), null);
  });
});

describe('anotações parecidas', () => {
  const notes = [
    { id: 1, text: 'Pregação sobre Davi e Golias: a coragem diante dos gigantes' },
    { id: 2, text: 'Estudo sobre o jejum de Daniel e a oração' },
    { id: 3, text: 'Receita de bolo de cenoura' },
    { id: 4, text: 'Os gigantes da vida e a coragem de Davi' },
  ];
  const index = buildIndex(notes);

  test('acha as que falam do mesmo assunto', () => {
    const hits = findSimilar(index, 'Davi enfrentou o gigante com coragem');
    assert.deepEqual(hits.map((h) => h.id).sort(), [1, 4]);
  });

  test('não mostra a própria anotação', () => {
    assert.ok(!findSimilar(index, notes[0].text, { excludeId: 1 }).some((h) => h.id === 1));
  });

  test('nota entre 0 e 1, da maior para a menor', () => {
    const hits = findSimilar(index, 'coragem de Davi contra os gigantes', { minScore: 0 });
    assert.ok(hits.every((h) => h.score >= 0 && h.score <= 1 + 1e-9));
    assert.ok(hits.every((h, i) => i === 0 || hits[i - 1].score >= h.score));
  });

  test('assunto sem relação não traz nada', () => {
    assert.deepEqual(findSimilar(index, 'computador quebrado'), []);
    assert.deepEqual(findSimilar(buildIndex([]), 'Davi'), []);
  });
});

describe('seus assuntos', () => {
  const model = trainThemeModel(themes, themeExamples);

  test('conta o assunto principal de cada anotação', () => {
    const topics = topicsOfNotes(model, [
      'vou fazer um propósito de jejum sem comer',
      'jejum de três dias buscando a Deus',
      'fui demitido e as contas estão chegando',
      'fui ao mercado',
    ]);
    assert.deepEqual(topics[0], { theme: 'Jejum', count: 2 });
    assert.equal(topics.reduce((n, t) => n + t.count, 0), 3);
  });

  test('sem anotações, sem assuntos', () => {
    assert.deepEqual(topicsOfNotes(model, []), []);
  });

  test('respeita o máximo pedido', () => {
    const texts = ['jejum sem comer', 'fui demitido do emprego', 'medo e pavor do escuro'];
    assert.ok(topicsOfNotes(model, texts, 2).length <= 2);
  });
});

describe('ordem dos temas pelo gosto da pessoa', () => {
  const groups = [
    { key: 'ai', kind: 'ai', title: 'Sugestões do EKS AI' },
    { key: 't1', kind: 'theme', title: 'Medo' },
    { key: 'p', kind: 'person', title: 'Sobre Davi' },
    { key: 't2', kind: 'theme', title: 'Fé e dúvida' },
  ];

  test('sem histórico nada muda', () => {
    assert.deepEqual(rankThemeGroups(groups, emptyFeedback()), groups);
  });

  test('tema mais aproveitado sobe, sem tirar os outros grupos do lugar', () => {
    const state = emptyFeedback();
    recordShown(state, [], ['Medo', 'Fé e dúvida']);
    recordPicked(state, 'Hb:11:1', 'Fé e dúvida');
    assert.deepEqual(rankThemeGroups(groups, state).map((g) => g.key), ['ai', 't2', 'p', 't1']);
  });
});

describe('Naive Bayes com rótulo sem exemplos', () => {
  test('rótulo com zero documentos não gera NaN', () => {
    const model = parseModel(
      JSON.stringify({ docs: { a: 0, b: 2 }, counts: { a: {}, b: { fe: 2 } }, totals: { a: 0, b: 2 }, vocab: { fe: true } })
    );
    const out = predict(model, ['fe']);
    assert.ok(out.every((p) => Number.isFinite(p.probability)), JSON.stringify(out));
    assert.equal(out[0].label, 'b');
  });

  test('modelo sem nenhum documento não tem palpite', () => {
    const model = parseModel(JSON.stringify({ docs: { a: 0 }, counts: { a: {} }, totals: { a: 0 }, vocab: { fe: true } }));
    assert.deepEqual(predict(model, ['fe']), []);
  });
});
