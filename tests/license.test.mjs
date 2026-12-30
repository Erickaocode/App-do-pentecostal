// Licenças das assinaturas (ai-proxy/license.js), com um KV de mentira em memória.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  grantLicense,
  newLicenseCode,
  normalizeCode,
  planAllows,
  PLAN_PRICES,
  readLicense,
  reverseGrant,
} from '../ai-proxy/license.js';

function fakeKv() {
  const data = new Map();
  return { data, get: async (k) => data.get(k) ?? null, put: async (k, v) => void data.set(k, v) };
}

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-22T12:00:00Z');
const plus = (date, days) => new Date(date.getTime() + days * DAY).toISOString();

describe('código da licença', () => {
  test('16 letras e números sem ambíguos, em grupos de 4', () => {
    for (let i = 0; i < 50; i += 1) {
      assert.match(newLicenseCode(), /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    }
    assert.notEqual(newLicenseCode(), newLicenseCode());
  });

  test('aceita o código digitado de qualquer jeito', () => {
    assert.equal(normalizeCode(' abcd efgh-jkmn pqrs '), 'ABCD-EFGH-JKMN-PQRS');
    assert.equal(normalizeCode('ABCDEFGHJKMNPQRS'), 'ABCD-EFGH-JKMN-PQRS');
  });

  test('recusa código com letra ambígua ou tamanho errado', () => {
    assert.equal(normalizeCode('ABCD-EFGH-JKMN-PQR0'), null);
    assert.equal(normalizeCode('ABCD-EFGH-JKMN-PQRI'), null);
    assert.equal(normalizeCode('ABCD-EFGH'), null);
    assert.equal(normalizeCode(42), null);
  });
});

describe('planos', () => {
  test('preços em centavos', () => {
    assert.deepEqual(PLAN_PRICES, { premium: 1990, pro: 4990, vitalicio: 49700 });
  });

  test('o que cada plano libera', () => {
    assert.equal(planAllows('premium', 'premium'), true);
    assert.equal(planAllows('premium', 'pro'), false);
    assert.equal(planAllows('pro', 'pro'), true);
    assert.equal(planAllows('vitalicio', 'pro'), true);
    assert.equal(planAllows('base', 'premium'), false);
  });
});

describe('licença no KV', () => {
  test('mensal vence em 30 dias', async () => {
    const kv = fakeKv();
    const lic = await grantLicense(kv, { plan: 'premium', email: 'a@b.com', now });
    assert.equal(lic.expiresAt, plus(now, 30));
    assert.deepEqual(await readLicense(kv, lic.code, now), { plan: 'premium', expiresAt: plus(now, 30) });
  });

  test('renovar antes de vencer soma 30 dias ao vencimento', async () => {
    const kv = fakeKv();
    const { code } = await grantLicense(kv, { plan: 'pro', email: 'a@b.com', now });
    const later = new Date(now.getTime() + 20 * DAY);
    const renewed = await grantLicense(kv, { plan: 'pro', email: 'a@b.com', code, now: later });
    assert.equal(renewed.code, code);
    assert.equal(renewed.expiresAt, plus(now, 60));
  });

  test('renovar depois de vencido conta de hoje', async () => {
    const kv = fakeKv();
    const { code } = await grantLicense(kv, { plan: 'pro', email: 'a@b.com', now });
    const later = new Date(now.getTime() + 45 * DAY);
    const renewed = await grantLicense(kv, { plan: 'pro', email: 'a@b.com', code, now: later });
    assert.equal(renewed.expiresAt, plus(later, 30));
  });

  test('Vitalício não vence, nem quando vem de um mensal', async () => {
    const kv = fakeKv();
    const { code } = await grantLicense(kv, { plan: 'premium', email: 'a@b.com', now });
    const lifetime = await grantLicense(kv, { plan: 'vitalicio', email: 'a@b.com', code, now });
    assert.equal(lifetime.expiresAt, null);
    assert.deepEqual(await readLicense(kv, code, new Date('2040-01-01')), { plan: 'vitalicio', expiresAt: null });
  });

  test('mensal pago com o código de um Vitalício não derruba o Vitalício', async () => {
    const kv = fakeKv();
    const { code } = await grantLicense(kv, { plan: 'vitalicio', email: 'a@b.com', now });
    const lic = await grantLicense(kv, { plan: 'premium', email: 'a@b.com', code, now });
    assert.deepEqual(lic, { code, plan: 'vitalicio', expiresAt: null });
    assert.deepEqual(await readLicense(kv, code, new Date('2040-01-01')), { plan: 'vitalicio', expiresAt: null });
  });

  test('Vitalício devolvido pode assinar um mensal com o mesmo código', async () => {
    const kv = fakeKv();
    const { code } = await grantLicense(kv, { plan: 'vitalicio', email: 'a@b.com', now });
    await reverseGrant(kv, { code, plan: 'vitalicio', now });
    const lic = await grantLicense(kv, { plan: 'premium', email: 'a@b.com', code, now });
    assert.deepEqual(lic, { code, plan: 'premium', expiresAt: plus(now, 30) });
  });

  test('vencida ou inexistente não vale', async () => {
    const kv = fakeKv();
    const { code } = await grantLicense(kv, { plan: 'premium', email: 'a@b.com', now });
    assert.equal(await readLicense(kv, code, new Date(now.getTime() + 31 * DAY)), null);
    assert.equal(await readLicense(kv, 'ABCD-EFGH-JKMN-PQRS', now), null);
    assert.equal(await readLicense(kv, 'lixo', now), null);
  });

  test('código para renovar que não existe vira licença nova', async () => {
    const kv = fakeKv();
    const lic = await grantLicense(kv, { plan: 'pro', email: 'a@b.com', code: 'ABCD-EFGH-JKMN-PQRS', now });
    assert.notEqual(lic.code, 'ABCD-EFGH-JKMN-PQRS');
  });
});
