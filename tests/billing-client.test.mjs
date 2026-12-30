// Cliente de cobrança do app (src/billing). A ponte é simulada.
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { BillingError, checkLicense, paymentStatus, startPayment } from '../src/billing/client.ts';

const realFetch = globalThis.fetch;
let calls;
function mockBridge(responses) {
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init, body: init.body ? JSON.parse(init.body) : null });
    const next = responses.shift();
    if (next === 'offline') throw new TypeError('Network request failed');
    return new Response(JSON.stringify(next.body ?? {}), { status: next.status ?? 200 });
  };
}
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('iniciar o pagamento', () => {
  test('manda plano e e-mail à ponte e devolve o link', async () => {
    mockBridge([{ body: { chargeId: 'abc', checkoutUrl: 'https://link.picpay.com/p/abc', claim: 'segredo' } }]);
    const out = await startPayment('pro', 'irmao@igreja.com');
    assert.deepEqual(out, { chargeId: 'abc', checkoutUrl: 'https://link.picpay.com/p/abc', claim: 'segredo' });
    assert.match(calls[0].url, /\/pay\/start\?app=/);
    assert.deepEqual(calls[0].body, { plan: 'pro', email: 'irmao@igreja.com' });
  });

  test('renovação manda o código atual', async () => {
    mockBridge([{ body: { chargeId: 'abc', checkoutUrl: 'https://x', claim: 'c' } }]);
    await startPayment('pro', 'a@b.com', 'ABCD-EFGH-JKMN-PQRS');
    assert.equal(calls[0].body.code, 'ABCD-EFGH-JKMN-PQRS');
  });

  test('erro da ponte vira BillingError com a mensagem dela', async () => {
    mockBridge([{ status: 503, body: { error: 'O pagamento ainda não está disponível. Tente em breve.' } }]);
    await assert.rejects(startPayment('pro', 'a@b.com'), (e) => e instanceof BillingError && /ainda não está disponível/.test(e.message));
  });

  test('sem internet vira mensagem amigável', async () => {
    mockBridge(['offline']);
    await assert.rejects(startPayment('pro', 'a@b.com'), /internet/);
  });

  test('resposta sem link é recusada', async () => {
    mockBridge([{ body: { chargeId: 'abc' } }]);
    await assert.rejects(startPayment('pro', 'a@b.com'), BillingError);
  });
});

describe('conferir o pagamento', () => {
  test('pendente', async () => {
    mockBridge([{ body: { status: 'pending' } }]);
    assert.deepEqual(await paymentStatus('abc', 'segredo'), { status: 'pending' });
    assert.deepEqual(calls[0].body, { chargeId: 'abc', claim: 'segredo' });
  });

  test('pago traz a licença pronta para guardar', async () => {
    mockBridge([{ body: { status: 'paid', code: 'ABCD-EFGH-JKMN-PQRS', plan: 'pro', expiresAt: '2027-01-21T12:00:00.000Z' } }]);
    const out = await paymentStatus('abc', 'segredo');
    assert.equal(out.status, 'paid');
    assert.equal(out.license.code, 'ABCD-EFGH-JKMN-PQRS');
    assert.equal(out.license.plan, 'pro');
    assert.equal(out.license.expiresAt, '2027-01-21T12:00:00.000Z');
    assert.ok(!Number.isNaN(Date.parse(out.license.checkedAt)));
  });

  test('devolvido não libera nada e avisa o app para tirar da lista', async () => {
    mockBridge([{ body: { status: 'refunded' } }]);
    assert.deepEqual(await paymentStatus('abc', 'segredo'), { status: 'refunded' });
  });
});

describe('conferir um código', () => {
  test('código válido', async () => {
    mockBridge([{ body: { plan: 'vitalicio', expiresAt: null } }]);
    const lic = await checkLicense(' abcd-efgh-jkmn-pqrs ');
    assert.equal(lic.code, 'ABCD-EFGH-JKMN-PQRS');
    assert.equal(lic.plan, 'vitalicio');
    assert.equal(lic.expiresAt, null);
  });

  test('404 da ponte com "unknown": código não existe (null)', async () => {
    mockBridge([{ status: 404, body: { error: 'Código não encontrado.', unknown: true } }]);
    assert.equal(await checkLicense('ABCD-EFGH-JKMN-PQRS'), null);
  });

  test('404 sem "unknown" (rota errada, ponte antiga) não apaga nada: lança erro', async () => {
    mockBridge([{ status: 404, body: { error: 'Não encontrado.' } }]);
    await assert.rejects(checkLicense('ABCD-EFGH-JKMN-PQRS'), BillingError);
  });

  test('sem internet lança erro (o app mantém a licença guardada)', async () => {
    mockBridge(['offline']);
    await assert.rejects(checkLicense('ABCD-EFGH-JKMN-PQRS'), BillingError);
  });

  test('resposta sem um plano conhecido lança erro (null apagaria o código guardado)', async () => {
    mockBridge([{ body: { plan: 'ouro', expiresAt: null } }, { body: {} }]);
    await assert.rejects(checkLicense('ABCD-EFGH-JKMN-PQRS'), BillingError);
    await assert.rejects(checkLicense('ABCD-EFGH-JKMN-PQRS'), BillingError);
  });
});

describe('plano que vale no aparelho', async () => {
  const { effectivePlan, licenseHeader, parsePendingPayment, parseStoredLicense, setActiveLicenseCode } = await import(
    '../src/billing/license.ts'
  );
  const lic = (plan, expiresAt) => ({ code: 'ABCD-EFGH-JKMN-PQRS', plan, expiresAt, checkedAt: '2026-12-01T00:00:00.000Z' });
  const now = new Date('2026-12-22T12:00:00Z');

  test('sem licença: Base', () => {
    assert.equal(effectivePlan(null, now), 'base');
  });

  test('mensal em dia vale, mesmo sem internet para conferir de novo', () => {
    assert.equal(effectivePlan(lic('pro', '2026-12-30T00:00:00.000Z'), now), 'pro');
  });

  test('mensal vencido volta ao Base', () => {
    assert.equal(effectivePlan(lic('premium', '2026-12-20T00:00:00.000Z'), now), 'base');
  });

  test('vencimento ilegível não libera o plano para sempre', () => {
    assert.equal(effectivePlan(lic('pro', 'data estragada'), now), 'base');
  });

  test('Vitalício não vence', () => {
    assert.equal(effectivePlan(lic('vitalicio', null), new Date('2050-01-01')), 'vitalicio');
  });

  test('licença guardada estragada ou adulterada é ignorada', () => {
    assert.deepEqual(parseStoredLicense(JSON.stringify(lic('pro', null))), lic('pro', null));
    for (const raw of [null, '', '{', '{"plan":"pro"}', JSON.stringify(lic('ouro', null)), JSON.stringify({ ...lic('pro', null), code: 5 })]) {
      assert.equal(parseStoredLicense(raw), null, String(raw));
    }
  });

  test('pagamento pendente guardado', () => {
    const pending = { chargeId: 'abc', claim: 'segredo', plan: 'pro' };
    assert.deepEqual(parsePendingPayment(JSON.stringify(pending)), pending);
    assert.equal(parsePendingPayment('{"chargeId":"abc"}'), null);
    assert.equal(parsePendingPayment(null), null);
  });

  test('cabeçalho da licença só quando há código', () => {
    setActiveLicenseCode(null);
    assert.deepEqual(licenseHeader(), {});
    setActiveLicenseCode('ABCD-EFGH-JKMN-PQRS');
    assert.deepEqual(licenseHeader(), { 'X-License': 'ABCD-EFGH-JKMN-PQRS' });
    setActiveLicenseCode(null);
  });
});

describe('renovação', async () => {
  const { renewalDue } = await import('../src/billing/license.ts');
  const lic = (plan, expiresAt) => ({ code: 'ABCD-EFGH-JKMN-PQRS', plan, expiresAt, checkedAt: '2026-12-01T00:00:00.000Z' });
  const now = new Date('2026-12-22T12:00:00Z');

  test('aparece a 5 dias ou menos do vencimento', () => {
    assert.equal(renewalDue(lic('pro', '2026-12-27T12:00:00.000Z'), now), true);
    assert.equal(renewalDue(lic('pro', '2026-12-28T13:00:00.000Z'), now), false);
  });

  test('vencida também pode renovar', () => {
    assert.equal(renewalDue(lic('premium', '2026-12-01T00:00:00.000Z'), now), true);
  });

  test('Vitalício e sem licença nunca renovam', () => {
    assert.equal(renewalDue(lic('vitalicio', null), now), false);
    assert.equal(renewalDue(null, now), false);
  });
});

describe('o que o botão de cada plano faz', async () => {
  const { purchaseFor } = await import('../src/billing/license.ts');
  const lic = (plan, expiresAt) => ({ code: 'ABCD-EFGH-JKMN-PQRS', plan, expiresAt, checkedAt: '2026-12-01T00:00:00.000Z' });
  const now = new Date('2026-12-22T12:00:00Z');
  const CODE = 'ABCD-EFGH-JKMN-PQRS';

  test('sem licença: assina, sem código', () => {
    assert.deepEqual(purchaseFor('pro', null, now), { action: 'buy' });
  });

  test('mesmo plano perto de vencer: renova com o mesmo código', () => {
    assert.deepEqual(purchaseFor('pro', lic('pro', '2026-12-25T00:00:00.000Z'), now), { action: 'renew', code: CODE });
  });

  test('mesmo plano já vencido: renova com o mesmo código (não cria outro)', () => {
    assert.deepEqual(purchaseFor('premium', lic('premium', '2026-12-01T00:00:00.000Z'), now), { action: 'renew', code: CODE });
  });

  test('mesmo plano longe de vencer: é o plano atual', () => {
    assert.deepEqual(purchaseFor('pro', lic('pro', '2027-01-20T00:00:00.000Z'), now), { action: 'current' });
  });

  test('subir de plano leva o mesmo código', () => {
    assert.deepEqual(purchaseFor('pro', lic('premium', '2027-01-10T00:00:00.000Z'), now), { action: 'buy', code: CODE });
    assert.deepEqual(purchaseFor('vitalicio', lic('pro', '2027-01-10T00:00:00.000Z'), now), { action: 'buy', code: CODE });
  });

  test('descer de plano só depois de vencer o atual', () => {
    assert.deepEqual(purchaseFor('premium', lic('pro', '2027-01-10T00:00:00.000Z'), now), { action: 'blocked' });
    assert.deepEqual(purchaseFor('premium', lic('pro', '2026-12-10T00:00:00.000Z'), now), { action: 'buy', code: CODE });
  });

  test('Vitalício já cobre tudo', () => {
    assert.deepEqual(purchaseFor('vitalicio', lic('vitalicio', null), now), { action: 'current' });
    assert.deepEqual(purchaseFor('pro', lic('vitalicio', null), now), { action: 'blocked' });
  });
});

describe('pagamentos em andamento', async () => {
  const { addPendingPayment, checkPendingPayments, parsePendingPayments } = await import('../src/billing/license.ts');
  const p = (chargeId, plan = 'pro') => ({ chargeId, claim: `s-${chargeId}`, plan });
  const license = (code) => ({ code, plan: 'pro', expiresAt: null, checkedAt: '2026-12-22T00:00:00.000Z' });

  test('lê a lista e também o formato antigo (um só)', () => {
    assert.deepEqual(parsePendingPayments(JSON.stringify([p('a'), p('b')])), [p('a'), p('b')]);
    assert.deepEqual(parsePendingPayments(JSON.stringify(p('a'))), [p('a')]);
    assert.deepEqual(parsePendingPayments(JSON.stringify([p('a'), { chargeId: 'x' }])), [p('a')]);
    assert.deepEqual(parsePendingPayments(null), []);
  });

  test('tocar em Assinar de novo guarda os dois pagamentos', () => {
    const list = addPendingPayment(addPendingPayment([], p('a')), p('b'));
    assert.deepEqual(list, [p('b'), p('a')]);
    assert.deepEqual(addPendingPayment(list, p('a')), [p('a'), p('b')]);
  });

  test('guarda no máximo 5', () => {
    let list = [];
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) list = addPendingPayment(list, p(id));
    assert.deepEqual(list.map((x) => x.chargeId), ['f', 'e', 'd', 'c', 'b']);
  });

  test('"Já paguei" confere todos: acha o pago mesmo que não seja o último', async () => {
    const result = await checkPendingPayments([p('b'), p('a')], async (item) =>
      item.chargeId === 'a' ? { status: 'paid', license: license('AAAA-AAAA-AAAA-AAAA') } : { status: 'pending' }
    );
    assert.deepEqual(result.licenses.map((l) => l.code), ['AAAA-AAAA-AAAA-AAAA']);
    assert.deepEqual(result.remaining, [p('b')]);
    assert.equal(result.failed, false);
  });

  test('devolvido sai da lista; sem internet fica para conferir depois', async () => {
    const result = await checkPendingPayments([p('a'), p('b')], async (item) => {
      if (item.chargeId === 'a') return { status: 'refunded' };
      throw new Error('offline');
    });
    assert.deepEqual(result.licenses, []);
    assert.deepEqual(result.remaining, [p('b')]);
    assert.equal(result.failed, true);
    assert.deepEqual(result.refunded, [p('a')]);
  });
});
