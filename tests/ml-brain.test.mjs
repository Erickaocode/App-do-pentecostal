// O "cérebro" do app com a Bíblia de verdade e um banco do usuário em memória.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { confidentTheme, forgetLearning, loadFeedback, notePicked, noteShown, themeModel } from '../src/ml/brain.ts';
import { guessThemes } from '../src/ml/themeModel.ts';

const raw = new DatabaseSync(fileURLToPath(new URL('../assets/bible/blivre.db', import.meta.url)), { readOnly: true });
const bible = {
  getFirstAsync: async (sql, ...args) => raw.prepare(sql).get(...args) ?? null,
  getAllAsync: async (sql, ...args) => raw.prepare(sql).all(...args),
};

function userDb() {
  const settings = new Map();
  return {
    settings,
    getFirstAsync: async (_sql, key) => (settings.has(key) ? { value: settings.get(key) } : null),
    runAsync: async (_sql, key, value) => void settings.set(key, value),
  };
}

describe('cérebro do app', () => {
  test('treina com os versículos da Bíblia do app', async () => {
    const model = await themeModel(bible, userDb());
    assert.equal(guessThemes(model, 'minha esposa e eu discutimos todo dia')[0]?.theme, 'Casamento e relacionamento');
  });

  test('guarda o que a pessoa insere no banco dela', async () => {
    const db = userDb();
    await noteShown(db, ['Fp:4:6'], ['Medo']);
    await notePicked(db, 'Fp:4:6', 'Medo', 'tenho medo do escuro');
    const saved = JSON.parse(db.settings.get('mlFeedback'));
    assert.deepEqual(saved.verses['Fp:4:6'], { shown: 1, picked: 1 });
    assert.equal(saved.examples[0].theme, 'Medo');
  });

  test('não guarda o texto da anotação, só atributos', async () => {
    const db = userDb();
    await notePicked(db, 'Jo:3:16', 'Amor', 'segredo da Maria: amo o João');
    assert.doesNotMatch(db.settings.get('mlFeedback'), /segredo da Maria/);
  });

  test('o modelo da pessoa muda depois que ela ensina', async () => {
    const db = userDb();
    const text = 'a luta no trabalho com o supervisor';
    for (let i = 0; i < 4; i += 1) await notePicked(db, 'Ef:6:12', 'Proteção e batalha espiritual', text);
    const model = await themeModel(bible, db);
    assert.equal(guessThemes(model, text)[0]?.theme, 'Proteção e batalha espiritual');
  });

  test('tema com certeza só quando o modelo tem confiança', async () => {
    const db = userDb();
    assert.equal(await confidentTheme(bible, db, 'vou fazer um propósito de jejum sem comer'), 'Jejum');
    assert.equal(await confidentTheme(bible, db, 'fui ao mercado'), undefined);
  });

  test('esquecer apaga tudo que foi aprendido', async () => {
    const db = userDb();
    await notePicked(db, 'Fp:4:6', 'Medo', 'medo');
    await forgetLearning(db);
    const state = await loadFeedback(db);
    assert.equal(state.examples.length, 0);
    assert.deepEqual(Object.keys(state.verses), []);
  });

  test('uma leitura que falha não apaga o que a pessoa ensinou', async () => {
    const db = userDb();
    const guardado = '{"guardado":true}';
    db.settings.set('mlFeedback', guardado);
    let falhar = true;
    const ler = db.getFirstAsync;
    db.getFirstAsync = async (...args) => {
      if (falhar) throw new Error('banco ocupado');
      return ler(...args);
    };
    await noteShown(db, ['jo:3:16'], ['Fé e dúvida']);
    assert.equal(db.settings.get('mlFeedback'), guardado);
    // Depois que o banco volta, lê de novo (não fica preso ao estado vazio).
    falhar = false;
    await notePicked(db, 'jo:3:16', 'Fé e dúvida', 'tenho medo de não ter fé');
    assert.notEqual(db.settings.get('mlFeedback'), guardado);
  });
});
