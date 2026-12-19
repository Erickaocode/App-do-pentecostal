// Motor de sugestões de versículos (sem internet) com a Bíblia de verdade.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { themeExamples } from '../src/ml/examples.ts';
import { trainThemeModel } from '../src/ml/themeModel.ts';
import { suggestVerses } from '../src/suggest/suggestVerses.ts';
import { stem } from '../src/suggest/text.ts';
import { themes } from '../src/suggest/themes.ts';
import { vocabulary } from '../src/suggest/vocabulary.ts';
import { people } from '../src/suggest/people.ts';
import { dailyVerses } from '../src/data/dailyVerses.ts';

const raw = new DatabaseSync(fileURLToPath(new URL('../assets/bible/blivre.db', import.meta.url)), { readOnly: true });
const bible = {
  getFirstAsync: async (sql, ...args) => raw.prepare(sql).get(...args) ?? null,
  getAllAsync: async (sql, ...args) => raw.prepare(sql).all(...args),
  execAsync: async () => {
    throw new Error('somente leitura');
  },
  runAsync: async () => {
    throw new Error('somente leitura');
  },
};
const model = trainThemeModel(themes, themeExamples);
const titles = (groups) => groups.map((g) => g.title);

describe('sugestões de versículos', () => {
  test('palavra-gatilho acha o tema', async () => {
    assert.ok(titles(await suggestVerses(bible, 'Estou muito preocupado com as contas')).includes('Ansiedade e preocupação'));
  });

  test('sem gatilho, o modelo acha o tema pelo sentido', async () => {
    const text = 'o pastor me pediu para cuidar dos adolescentes';
    assert.ok(!titles(await suggestVerses(bible, text)).includes('Liderança e serviço'));
    const groups = await suggestVerses(bible, text, { model });
    const group = groups.find((g) => g.title === 'Liderança e serviço');
    assert.ok(group, titles(groups).join(', '));
    assert.equal(group.items[0].detail, 'Pelo sentido do seu texto');
  });

  test('tema achado por gatilho não se repete pelo modelo', async () => {
    const groups = await suggestVerses(bible, 'Estou muito preocupado com as contas', { model });
    assert.equal(titles(groups).filter((t) => t === 'Ansiedade e preocupação').length, 1);
  });

  test('nunca sugere o mesmo versículo duas vezes', async () => {
    const groups = await suggestVerses(bible, 'medo, ansiedade, tristeza e solidão na família', { model });
    const keys = groups.flatMap((g) => g.items.map(({ verse: v }) => `${v.book_abbrev}:${v.chapter}:${v.verse}`));
    assert.equal(new Set(keys).size, keys.length);
  });

  test('texto vazio não sugere nada', async () => {
    assert.deepEqual(await suggestVerses(bible, '   ', { model }), []);
  });
});

describe('vocabulário bíblico', () => {
  const strip = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const words = [...new Set(raw.prepare('SELECT text FROM verses').all().flatMap(({ text }) => strip(text).split(/[^a-z]+/)))];
  const set = new Set(words);
  // Mesmo jeito do motor: palavras de 7+ letras casam pelo radical, as curtas inteiras.
  const inBible = (w) => (w.length >= 7 ? words.some((x) => x.startsWith(stem(w))) : set.has(w));

  test('toda palavra bíblica do vocabulário existe na Bíblia do app', () => {
    const dead = Object.entries(vocabulary).flatMap(([k, list]) => list.filter((w) => !inBible(w)).map((w) => `${k}→${w}`));
    assert.deepEqual(dead, []);
  });
});

describe('referências escolhidas à mão', () => {
  const exists = raw.prepare('SELECT 1 FROM verses WHERE book_abbrev = ? AND chapter = ? AND verse = ?');
  const missing = (list) => list.filter(([b, c, v]) => !exists.get(b, c, v)).map(([b, c, v]) => `${b} ${c}:${v}`);

  test('versículos-chave dos temas existem', () => {
    assert.deepEqual(themes.flatMap((t) => missing(t.verses)), []);
  });

  test('versículos dos personagens existem', () => {
    assert.deepEqual(people.flatMap((p) => missing(p.verses)), []);
  });

  test('versículos do dia existem', () => {
    assert.deepEqual(missing(dailyVerses), []);
  });
});
