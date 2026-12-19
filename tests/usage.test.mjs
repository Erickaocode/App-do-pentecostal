// Cota diária de sugestões do EKS AI na nuvem, com um banco em memória.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { canUseCloudSuggestion, CLOUD_SUGGESTIONS_PER_DAY, recordCloudSuggestion } from '../src/ai/usage.ts';

function userDb() {
  const settings = new Map();
  return {
    settings,
    // Um pouco de espera, como no SQLite de verdade: deixa as corridas aparecerem.
    getFirstAsync: async (_sql, key) => {
      await new Promise((r) => setTimeout(r, 1));
      return settings.has(key) ? { value: settings.get(key) } : null;
    },
    runAsync: async (_sql, key, value) => {
      await new Promise((r) => setTimeout(r, 1));
      settings.set(key, value);
    },
  };
}

describe('cota da nuvem', () => {
  test('plano grátis não usa a nuvem', async () => {
    assert.equal(await canUseCloudSuggestion(userDb(), 'base'), false);
  });

  test('premium para depois da cota do dia', async () => {
    const db = userDb();
    for (let i = 0; i < CLOUD_SUGGESTIONS_PER_DAY.premium; i += 1) await recordCloudSuggestion(db);
    assert.equal(await canUseCloudSuggestion(db, 'premium'), false);
    assert.equal(await canUseCloudSuggestion(db, 'pro'), true);
  });

  test('sugestões ao mesmo tempo contam todas', async () => {
    const db = userDb();
    await Promise.all([recordCloudSuggestion(db), recordCloudSuggestion(db), recordCloudSuggestion(db)]);
    assert.equal(JSON.parse(db.settings.get('cloudSuggestionsUsage')).count, 3);
  });

  test('registro estragado recomeça do zero', async () => {
    const db = userDb();
    db.settings.set('cloudSuggestionsUsage', '{quebrado');
    assert.equal(await canUseCloudSuggestion(db, 'premium'), true);
  });
});
