// A IA não pode oscilar com a tradução: os assuntos saem sempre da mesma Bíblia (themeDb) e
// só o texto mostrado muda com a versão da tela.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildTaskMessages } from '../ai-proxy/tasks.js';
import { generateOutline } from '../src/ai/outline.ts';
import { buildOutlineMessages } from '../src/ai/outlinePrompt.ts';
import { themeExamples } from '../src/ml/examples.ts';
import { baseModel, notePicked, themeModel } from '../src/ml/brain.ts';
import { suggestVerses } from '../src/suggest/suggestVerses.ts';
import { themes } from '../src/suggest/themes.ts';

function open(file) {
  const raw = new DatabaseSync(fileURLToPath(new URL(`../assets/bible/${file}`, import.meta.url)), { readOnly: true });
  return {
    getFirstAsync: async (sql, ...args) => raw.prepare(sql).get(...args) ?? null,
    getAllAsync: async (sql, ...args) => raw.prepare(sql).all(...args),
    // Banco só leitura: a busca cai no plano B, na memória (como na versão web).
    withTransactionAsync: async () => {
      throw new Error('no such module: fts5');
    },
  };
}
const blivre = open('blivre.db');
const onbv = open('onbv.db');
const topics = (groups) =>
  groups.filter((g) => g.kind === 'theme' || g.kind === 'person')
    .map((g) => `${g.title}: ${g.items.map(({ verse: v }) => `${v.book_abbrev} ${v.chapter}:${v.verse}`).join(', ')}`);

describe('IA com mais de uma versão da Bíblia', () => {
  test('citar um versículo dá os mesmos assuntos em qualquer versão', async () => {
    const model = await baseModel(blivre);
    const names = new Map((await blivre.getAllAsync('SELECT abbrev, name FROM books')).map((b) => [b.abbrev, b.name]));
    for (const theme of themes) {
      const [book, chapter, verse] = theme.verses[0];
      const text = `${themeExamples[theme.name][0]} (${names.get(book)} ${chapter}:${verse})`;
      const a = await suggestVerses(blivre, text, { model, themeDb: blivre });
      const b = await suggestVerses(onbv, text, { model, themeDb: blivre });
      assert.deepEqual(topics(b), topics(a), text);
    }
  });

  test('o texto mostrado é o da versão da tela', async () => {
    const groups = await suggestVerses(onbv, 'estou com medo do futuro', { themeDb: blivre });
    const { verse } = groups[0].items[0];
    const shown = await onbv.getFirstAsync(
      'SELECT text FROM verses WHERE book_abbrev = ? AND chapter = ? AND verse = ?', verse.book_abbrev, verse.chapter, verse.verse
    );
    assert.equal(verse.text, shown.text);
  });

  test('esboço sem internet escolhe os mesmos versículos', async () => {
    const refs = async (db) => {
      const { outline } = await generateOutline(db, { title: 'Ansiedade', baseText: 'Filipenses 4:6' }, null, blivre);
      return outline.points.map((p) => [p.title, ...p.verses.slice(0, 2).map((v) => `${v.book_abbrev} ${v.chapter}:${v.verse}`)]);
    };
    assert.deepEqual((await refs(onbv))[0], (await refs(blivre))[0]);
  });

  test('o modelo pessoal acompanha o modelo base', async () => {
    const settings = new Map();
    const user = {
      getFirstAsync: async (_sql, key) => (settings.has(key) ? { value: settings.get(key) } : null),
      runAsync: async (_sql, key, value) => void settings.set(key, value),
    };
    await notePicked(user, 'Fp:4:6', 'Medo', 'tenho medo do escuro');
    const first = await themeModel(blivre, user);
    assert.equal(await themeModel(blivre, user), first);
    assert.notEqual(await themeModel(onbv, user), first);
  });

  test('a IA recebe a versão e o texto base que a pessoa lê', () => {
    const input = { title: 'Paz', baseText: 'Fp 4:6', bible: 'Biblica® Open Nova Bíblia Viva', baseVerse: 'Filipenses 4:6 — “Não se preocupem”' };
    const [, user] = buildTaskMessages('outline', input);
    assert.match(user.content, /pregador lê: Biblica® Open Nova Bíblia Viva/);
    assert.match(user.content, /Texto base nessa versão: Filipenses 4:6 — “Não se preocupem”/);
    assert.equal(user.content, buildOutlineMessages(input)[1].content);
    assert.doesNotMatch(buildTaskMessages('outline', { title: 'Paz' })[1].content, /pregador lê|nessa versão/);
  });
});
