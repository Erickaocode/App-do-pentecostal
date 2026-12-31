// Confere os bancos das versões da Bíblia que vão com o app: grifos, favoritos e
// anotações são gravados pela sigla do livro, então todas precisam das mesmas siglas.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assetHash } from '../src/bible/assetHash.ts';
import { dailyVerses } from '../src/data/dailyVerses.ts';

const source = readFileSync(new URL('../src/bible/versions.ts', import.meta.url), 'utf8');
const files = [...source.matchAll(/require\('\.\.\/\.\.\/assets\/bible\/(.+?)'\)/g)].map((m) => m[1]);
const open = (file) =>
  new DatabaseSync(fileURLToPath(new URL(`../assets/bible/${file}`, import.meta.url)), { readOnly: true });
const booksOf = (db) =>
  db.prepare('SELECT abbrev, name, chapter_count FROM books ORDER BY book_order').all().map((b) => ({ ...b }));
const reference = booksOf(open('blivre.db'));

describe('versões da Bíblia', () => {
  test('a lista tem a Bíblia Livre e a Nova Bíblia Viva', () => {
    assert.deepEqual(files, ['blivre.db', 'onbv.db']);
  });

  for (const file of files) {
    const db = open(file);

    test(`${file} tem os mesmos livros e capítulos`, () => {
      assert.equal(reference.length, 66);
      assert.deepEqual(booksOf(db), reference);
    });

    test(`${file} não tem versículo vazio`, () => {
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM verses WHERE trim(text) = ''").get().n, 0);
    });

    test(`${file} tem todos os versículos do dia`, () => {
      const find = db.prepare('SELECT id FROM verses WHERE book_abbrev = ? AND chapter = ? AND verse = ?');
      for (const ref of dailyVerses) assert.ok(find.get(...ref), ref.join(' '));
    });
  }
});

describe('atualização do texto', () => {
  const code = 'accc1706dec6c957c50d5ad0224865df';

  test('no celular usa o código que vem pronto', () => {
    assert.equal(assetHash({ hash: 'abc', uri: `/x/blivre.${code}.db` }), 'abc');
  });

  test('no navegador lê o código do nome do arquivo', () => {
    assert.equal(assetHash({ hash: null, uri: `/assets/bible/blivre.${code}.db` }), code);
    assert.equal(assetHash({ hash: null, uri: `https://x.y/blivre.${code}.db?platform=web` }), code);
    assert.equal(assetHash({ hash: null, uri: '/assets/bible/blivre.db' }), null);
  });
});
