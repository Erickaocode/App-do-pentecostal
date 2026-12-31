// Acerto do Salmo 46: o que a pessoa salvou acompanha o versículo para o número novo.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { shiftPsalm46, shiftPsalm46Keys } from '../src/db/migrations.ts';

function userDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT, book_abbrev TEXT, chapter INTEGER, verse INTEGER);
    CREATE TABLE favorites (id INTEGER PRIMARY KEY, book_abbrev TEXT, chapter INTEGER, verse INTEGER, verse_text TEXT,
      UNIQUE(book_abbrev, chapter, verse));
    CREATE TABLE highlights (id INTEGER PRIMARY KEY, book_abbrev TEXT NOT NULL, chapter INTEGER NOT NULL,
      verse INTEGER NOT NULL, color TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(book_abbrev, chapter, verse));
  `);
  return {
    raw,
    execAsync: async (sql) => raw.exec(sql),
    getFirstAsync: async (sql, ...args) => raw.prepare(sql).get(...args) ?? null,
    runAsync: async (sql, ...args) => raw.prepare(sql).run(...args),
  };
}

const highlight = (db, book, chapter, verse, color) =>
  db.raw.prepare("INSERT INTO highlights (book_abbrev, chapter, verse, color, created_at) VALUES (?, ?, ?, ?, 'x')")
    .run(book, chapter, verse, color);
const highlights = (db) =>
  db.raw.prepare('SELECT book_abbrev b, chapter c, verse v, color FROM highlights ORDER BY b, c, v').all()
    .map((r) => `${r.b} ${r.c}:${r.v} ${r.color}`);

describe('acerto do Salmo 46', () => {
  test('o texto do app tem os 11 versículos no lugar certo', () => {
    const bible = new DatabaseSync(fileURLToPath(new URL('../assets/bible/blivre.db', import.meta.url)), { readOnly: true });
    const rows = bible.prepare("SELECT text FROM verses WHERE book_abbrev = 'Sl' AND chapter = 46 ORDER BY verse").all();
    assert.equal(rows.length, 11);
    assert.match(rows[2].text, /^Ainda que suas águas/);
    assert.match(rows[9].text, /sabei que eu sou Deus/);
  });

  test('grifos seguidos andam um número sem se atropelar', async () => {
    const db = userDb();
    for (let v = 3; v <= 10; v += 1) highlight(db, 'Sl', 46, v, `cor${v}`);
    highlight(db, 'Sl', 46, 1, 'azul');
    await shiftPsalm46(db);
    assert.deepEqual(highlights(db).sort(), [
      'Sl 46:1 azul',
      ...Array.from({ length: 8 }, (_, i) => `Sl 46:${i + 4} cor${i + 3}`),
    ].sort());
  });

  test('grifo no versículo 2 antigo pinta o 2 e o 3', async () => {
    const db = userDb();
    highlight(db, 'Sl', 46, 2, 'verde');
    highlight(db, 'Sl', 46, 3, 'rosa');
    await shiftPsalm46(db);
    assert.deepEqual(highlights(db), ['Sl 46:2 verde', 'Sl 46:3 verde', 'Sl 46:4 rosa']);
  });

  test('outros salmos e livros ficam como estão', async () => {
    const db = userDb();
    highlight(db, 'Sl', 47, 5, 'azul');
    highlight(db, 'Gn', 46, 5, 'azul');
    await shiftPsalm46(db);
    assert.deepEqual(highlights(db), ['Gn 46:5 azul', 'Sl 47:5 azul']);
  });

  test('favoritos e anotações acompanham o versículo', async () => {
    const db = userDb();
    db.raw.exec(`
      INSERT INTO favorites (book_abbrev, chapter, verse, verse_text) VALUES ('Sl', 46, 9, 'Ficai quietos');
      INSERT INTO notes (title, book_abbrev, chapter, verse) VALUES ('com', 'Sl', 46, 9), ('sem', NULL, NULL, NULL);
    `);
    await shiftPsalm46(db);
    assert.deepEqual({ ...db.raw.prepare('SELECT verse, verse_text FROM favorites').get() }, { verse: 10, verse_text: 'Ficai quietos' });
    assert.deepEqual(db.raw.prepare('SELECT verse FROM notes ORDER BY id').all().map((n) => n.verse), [10, null]);
  });

  test('o aprendizado também acompanha', async () => {
    const stats = { shown: 2, picked: 1 };
    const raw = JSON.stringify({ verses: { 'Sl:46:1': stats, 'Sl:46:9': stats, 'Sl:46:10': stats, 'Sl:4:6': stats }, themes: {}, examples: [] });
    assert.deepEqual(Object.keys(JSON.parse(shiftPsalm46Keys(raw)).verses), ['Sl:46:1', 'Sl:46:10', 'Sl:46:11', 'Sl:4:6']);
    const db = userDb();
    db.raw.prepare("INSERT INTO settings VALUES ('mlFeedback', ?)").run('{estragado');
    await shiftPsalm46(db);
    assert.equal(db.raw.prepare('SELECT value FROM settings').get().value, '{estragado');
  });
});
