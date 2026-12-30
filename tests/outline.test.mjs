// Esboço básico (sem internet) com a Bíblia de verdade.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { generateOutline } from '../src/ai/outline.ts';

const raw = new DatabaseSync(fileURLToPath(new URL('../assets/bible/blivre.db', import.meta.url)), { readOnly: true });
const bible = {
  getFirstAsync: async (sql, ...args) => raw.prepare(sql).get(...args) ?? null,
  getAllAsync: async (sql, ...args) => raw.prepare(sql).all(...args),
};
const outlineOf = async (request) => (await generateOutline(bible, request, null)).outline;

describe('esboço sem internet', () => {
  test('título do primeiro ponto com personagem não repete "sobre"', async () => {
    const outline = await outlineOf({ title: 'Davi e Golias' });
    assert.equal(outline.points[0].title, 'O que a Palavra diz sobre Davi');
    assert.equal(outline.points[1].title, 'Sobre Davi');
  });

  test('título do primeiro ponto com tema', async () => {
    const outline = await outlineOf({ title: 'Ansiedade' });
    assert.equal(outline.points[0].title, 'O que a Palavra diz sobre ansiedade e preocupação');
  });

  test('o texto base escolhido não volta como versículo de apoio', async () => {
    const outline = await outlineOf({ title: 'Ansiedade', baseText: 'Filipenses 4:6' });
    assert.equal(outline.baseVerse.text.length > 0, true);
    const support = outline.points.flatMap((p) => p.verses.map((v) => v.id));
    assert.equal(support.includes(outline.baseVerse.id), false);
  });
});
