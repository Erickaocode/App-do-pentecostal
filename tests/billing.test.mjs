// Rotas de pagamento e licença da ponte. PicPay e KV são de mentira: nada sai para a internet.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import worker from '../ai-proxy/worker.js';
import { clearTokenCache } from '../ai-proxy/payments/picpay.js';

const BASE = 'https://ponte.test';
const APP_KEY = 'codigo-de-teste';
const realFetch = globalThis.fetch;

function fakeKv() {
  const data = new Map();
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    put: async (k, v) => void data.set(k, v),
    delete: async (k) => void data.delete(k),
  };
}

function makeEnv(overrides = {}) {
  return {
    APP_KEY,
    REQUIRE_APP_KEY: 'true',
    PICPAY_CLIENT_ID: 'id',
    PICPAY_CLIENT_SECRET: 'segredo',
    PICPAY_WEBHOOK_KEY: 'chave-do-aviso',
    ADMIN_TOKEN: 'token-admin',
    LICENSES: fakeKv(),
    ...overrides,
  };
}

/** PicPay simulado; `state.paid` decide se a cobrança aparece paga. */
let state;
function mockPicpay() {
  state = { paid: false, refunded: false, created: 0, closed: 0, statusChecks: 0 };
  globalThis.fetch = async (url) => {
    const path = new URL(String(url)).pathname;
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
    if (path === '/oauth2/token') return json({ access_token: 'tok', expires_in: 300 });
    if (path === '/v1/paymentlink/create') {
      state.created += 1;
      return json({ link: `https://link.picpay.com/p/link${state.created}` }, 201);
    }
    if (/\/transactions$/.test(path)) {
      state.statusChecks += 1;
      if (state.refunded) return json({ transactions: [{ id: 't1', status: 'REFUNDED' }] });
      return json({ transactions: state.paid ? [{ id: 't1', status: 'PAYED' }] : [] });
    }
    if (/\/inactive$/.test(path)) {
      state.closed += 1;
      return json({});
    }
    throw new Error(`pedido inesperado: ${path}`);
  };
}

function call(path, { body, headers = {}, env, key = APP_KEY } = {}) {
  const url = new URL(path, BASE);
  if (key) url.searchParams.set('app', key);
  return worker.fetch(
    new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}) }),
    env
  );
}

beforeEach(() => {
  clearTokenCache();
  mockPicpay();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function start(env, body = { plan: 'pro', email: 'Irmao@Igreja.com' }) {
  const res = await call('/pay/start', { body, env });
  return { res, data: await res.json() };
}

describe('/pay/start', () => {
  test('cria a cobrança e devolve o link e o segredo do aparelho', async () => {
    const env = makeEnv();
    const { res, data } = await start(env);
    assert.equal(res.status, 200);
    assert.equal(data.chargeId, 'link1');
    assert.equal(data.checkoutUrl, 'https://link.picpay.com/p/link1');
    assert.match(data.claim, /^[0-9a-f]{32,}$/);
    const saved = JSON.parse(env.LICENSES.data.get('charge:link1'));
    assert.equal(saved.email, 'irmao@igreja.com');
    assert.equal(saved.plan, 'pro');
    assert.notEqual(saved.claimHash, data.claim);
  });

  test('plano gratuito ou inexistente dá 400', async () => {
    for (const plan of ['base', 'ouro', undefined]) {
      assert.equal((await start(makeEnv(), { plan, email: 'a@b.com' })).res.status, 400, String(plan));
    }
  });

  test('e-mail inválido dá 400', async () => {
    for (const email of ['', 'sem-arroba', 'a@b', `${'x'.repeat(130)}@b.com`, 42]) {
      assert.equal((await start(makeEnv(), { plan: 'pro', email })).res.status, 400, String(email));
    }
  });

  test('sem as credenciais do PicPay: pagamento indisponível (503)', async () => {
    const { res, data } = await start(makeEnv({ PICPAY_CLIENT_ID: undefined }));
    assert.equal(res.status, 503);
    assert.match(data.error, /ainda não está disponível/);
    assert.equal(state.created, 0);
  });

  test('sem o KV das licenças: indisponível (503)', async () => {
    assert.equal((await start(makeEnv({ LICENSES: undefined }))).res.status, 503);
  });

  test('passa pelo limite de pedidos por aparelho', async () => {
    const env = makeEnv({ LIMITER: { limit: async () => ({ success: false }) } });
    assert.equal((await start(env)).res.status, 429);
  });

  test('precisa do código do app', async () => {
    const res = await call('/pay/start', { body: { plan: 'pro', email: 'a@b.com' }, env: makeEnv(), key: null });
    assert.equal(res.status, 403);
  });
});

describe('/pay/status', () => {
  test('pendente e depois pago: entrega o código da licença uma vez criada', async () => {
    const env = makeEnv();
    const { data } = await start(env);
    let res = await call('/pay/status', { body: { chargeId: data.chargeId, claim: data.claim }, env });
    assert.deepEqual(await res.json(), { status: 'pending' });

    state.paid = true;
    res = await call('/pay/status', { body: { chargeId: data.chargeId, claim: data.claim }, env });
    const paid = await res.json();
    assert.equal(paid.status, 'paid');
    assert.equal(paid.plan, 'pro');
    assert.match(paid.code, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    assert.equal(state.closed, 1);

    // Perguntar de novo devolve o mesmo código, sem consultar o PicPay.
    const checks = state.statusChecks;
    res = await call('/pay/status', { body: { chargeId: data.chargeId, claim: data.claim }, env });
    assert.equal((await res.json()).code, paid.code);
    assert.equal(state.statusChecks, checks);
  });

  test('segredo errado não vê o código (403)', async () => {
    const env = makeEnv();
    const { data } = await start(env);
    state.paid = true;
    const res = await call('/pay/status', { body: { chargeId: data.chargeId, claim: 'f'.repeat(32) }, env });
    assert.equal(res.status, 403);
  });

  test('cobrança que não existe dá 404', async () => {
    const res = await call('/pay/status', { body: { chargeId: 'nada', claim: 'x' }, env: makeEnv() });
    assert.equal(res.status, 404);
  });
});

describe('/pay/webhook (aviso do PicPay)', () => {
  const aviso = (id) => ({ data: { transaction: { status: 'PAYED', id: 't1' }, charge: { paymentLinkId: id } }, type: 'PAYMENT' });

  test('chave errada ou ausente dá 401', async () => {
    const env = makeEnv();
    assert.equal((await call('/pay/webhook', { body: aviso('link1'), env, key: null })).status, 401);
    const res = await call('/pay/webhook', { body: aviso('link1'), env, key: null, headers: { authorization: 'chute' } });
    assert.equal(res.status, 401);
  });

  test('não confia no corpo: confere no PicPay antes de criar a licença', async () => {
    const env = makeEnv();
    const { data } = await start(env);
    const headers = { authorization: 'chave-do-aviso' };
    // O aviso diz "pago", mas o PicPay ainda não tem a transação.
    await call('/pay/webhook', { body: aviso(data.chargeId), env, key: null, headers });
    assert.equal(JSON.parse(env.LICENSES.data.get(`charge:${data.chargeId}`)).status, 'pending');

    state.paid = true;
    const res = await call('/pay/webhook', { body: aviso(data.chargeId), env, key: null, headers });
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(env.LICENSES.data.get(`charge:${data.chargeId}`)).status, 'paid');
  });

  test('aviso repetido não cria outra licença', async () => {
    const env = makeEnv();
    const { data } = await start(env);
    state.paid = true;
    const headers = { authorization: 'chave-do-aviso' };
    await call('/pay/webhook', { body: aviso(data.chargeId), env, key: null, headers });
    await call('/pay/webhook', { body: aviso(data.chargeId), env, key: null, headers });
    const licenses = [...env.LICENSES.data.keys()].filter((k) => k.startsWith('lic:'));
    assert.equal(licenses.length, 1);
  });

  test('aviso com UUID no paymentLinkId e o link curto no checkoutLink acha a cobrança', async () => {
    const env = makeEnv();
    const { data } = await start(env);
    state.paid = true;
    const body = {
      data: {
        transaction: { status: 'PAYED', id: 't1' },
        charge: { paymentLinkId: '52e354be-6e4b-42c5-957b-c3a90311e04e', checkoutLink: `https://link.picpay.com/p/${data.chargeId}` },
      },
      type: 'PAYMENT',
    };
    await call('/pay/webhook', { body, env, key: null, headers: { authorization: 'chave-do-aviso' } });
    assert.equal(JSON.parse(env.LICENSES.data.get(`charge:${data.chargeId}`)).status, 'paid');
  });

  test('aviso de cobrança desconhecida é ignorado com 200', async () => {
    const res = await call('/pay/webhook', {
      body: aviso('desconhecida'),
      env: makeEnv(),
      key: null,
      headers: { authorization: 'chave-do-aviso' },
    });
    assert.equal(res.status, 200);
  });

  test('o limite por aparelho não barra os avisos do PicPay', async () => {
    const env = makeEnv({ LIMITER: { limit: async () => ({ success: false }) } });
    const res = await call('/pay/webhook', { body: aviso('x'), env, key: null, headers: { authorization: 'chave-do-aviso' } });
    assert.equal(res.status, 200);
  });
});

describe('renovação e /license', () => {
  test('pagar de novo com o código renova a mesma licença', async () => {
    const env = makeEnv();
    const first = (await start(env)).data;
    state.paid = true;
    const paid = await (await call('/pay/status', { body: { chargeId: first.chargeId, claim: first.claim }, env })).json();

    state.paid = false;
    const again = (await start(env, { plan: 'pro', email: 'a@b.com', code: paid.code.toLowerCase() })).data;
    state.paid = true;
    const renewed = await (await call('/pay/status', { body: { chargeId: again.chargeId, claim: again.claim }, env })).json();
    assert.equal(renewed.code, paid.code);
    assert.ok(Date.parse(renewed.expiresAt) > Date.parse(paid.expiresAt));
  });

  test('código inválido para renovar dá 400', async () => {
    assert.equal((await start(makeEnv(), { plan: 'pro', email: 'a@b.com', code: 'xyz' })).res.status, 400);
  });

  test('/license mostra o plano do código; código desconhecido dá 404', async () => {
    const env = makeEnv();
    const { data } = await start(env);
    state.paid = true;
    const paid = await (await call('/pay/status', { body: { chargeId: data.chargeId, claim: data.claim }, env })).json();
    const res = await call('/license', { body: { code: paid.code }, env });
    assert.deepEqual(await res.json(), { plan: 'pro', expiresAt: paid.expiresAt });
    assert.equal((await call('/license', { body: { code: 'ABCD-EFGH-JKMN-PQRS' }, env })).status, 404);
  });

  test('código desconhecido avisa "unknown", diferente do 404 de rota errada', async () => {
    const res = await call('/license', { body: { code: 'ABCD-EFGH-JKMN-PQRS' }, env: makeEnv() });
    assert.equal(res.status, 404);
    assert.equal((await res.json()).unknown, true);
    const wrong = await call('/licenca', { body: {}, env: makeEnv() });
    assert.notEqual((await wrong.json()).unknown, true);
  });

  test('código vencido mostra o vencimento (o app guarda para renovar)', async () => {
    const env = makeEnv();
    env.LICENSES.data.set('lic:ABCD-EFGH-JKMN-PQRS', JSON.stringify({ plan: 'premium', email: '', expiresAt: '2020-01-01T00:00:00.000Z' }));
    const res = await call('/license', { body: { code: 'abcd efgh jkmn pqrs' }, env });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { plan: 'premium', expiresAt: '2020-01-01T00:00:00.000Z' });
  });
});

describe('devolução e contestação', () => {
  const headers = { authorization: 'chave-do-aviso' };
  const aviso = (id) => ({ data: { transaction: { status: 'REFUNDED', id: 't1' }, charge: { paymentLinkId: id } }, type: 'PAYMENT' });
  const pay = async (env, body) => {
    const { data } = await start(env, body);
    state.paid = true;
    const paid = await (await call('/pay/status', { body: { chargeId: data.chargeId, claim: data.claim }, env })).json();
    state.paid = false;
    return { ...paid, chargeId: data.chargeId, claim: data.claim };
  };

  test('aviso de devolução encerra o plano criado por aquele pagamento', async () => {
    const env = makeEnv();
    const paid = await pay(env, { plan: 'vitalicio', email: 'a@b.com' });
    state.refunded = true;
    await call('/pay/webhook', { body: aviso(paid.chargeId), env, key: null, headers });
    const info = await (await call('/license', { body: { code: paid.code }, env })).json();
    assert.ok(Date.parse(info.expiresAt) <= Date.now(), 'o código fica vencido');
    const status = await (await call('/pay/status', { body: { chargeId: paid.chargeId, claim: paid.claim }, env })).json();
    assert.equal(status.status, 'refunded');
  });

  test('devolução de uma renovação tira só os 30 dias dela', async () => {
    const env = makeEnv();
    const first = await pay(env, { plan: 'pro', email: 'a@b.com' });
    const renewal = await pay(env, { plan: 'pro', email: 'a@b.com', code: first.code });
    state.refunded = true;
    await call('/pay/webhook', { body: aviso(renewal.chargeId), env, key: null, headers });
    const info = await (await call('/license', { body: { code: first.code }, env })).json();
    assert.equal(info.expiresAt, first.expiresAt);
  });

  test('mensal pago depois do Vitalício mostra e mantém o Vitalício, mesmo se devolvido', async () => {
    const env = makeEnv();
    const lifetime = await pay(env, { plan: 'vitalicio', email: 'a@b.com' });
    const monthly = await pay(env, { plan: 'premium', email: 'a@b.com', code: lifetime.code });
    assert.equal(monthly.plan, 'vitalicio');
    assert.equal(monthly.expiresAt, null);
    state.refunded = true;
    await call('/pay/webhook', { body: aviso(monthly.chargeId), env, key: null, headers });
    const info = await (await call('/license', { body: { code: lifetime.code }, env })).json();
    assert.deepEqual(info, { plan: 'vitalicio', expiresAt: null });
  });

  test('devolução avisada duas vezes desconta uma vez só', async () => {
    const env = makeEnv();
    const first = await pay(env, { plan: 'pro', email: 'a@b.com' });
    const renewal = await pay(env, { plan: 'pro', email: 'a@b.com', code: first.code });
    state.refunded = true;
    await call('/pay/webhook', { body: aviso(renewal.chargeId), env, key: null, headers });
    await call('/pay/webhook', { body: aviso(renewal.chargeId), env, key: null, headers });
    const info = await (await call('/license', { body: { code: first.code }, env })).json();
    assert.equal(info.expiresAt, first.expiresAt);
  });
});

describe('/admin/license (códigos para os convidados)', () => {
  const admin = { Authorization: 'Bearer token-admin' };

  test('o dono acha os códigos pelo e-mail (pessoa que perdeu o código)', async () => {
    const env = makeEnv();
    const { data } = await start(env, { plan: 'pro', email: 'Irmao@Igreja.com' });
    state.paid = true;
    const paid = await (await call('/pay/status', { body: { chargeId: data.chargeId, claim: data.claim }, env })).json();
    const res = await call('/admin/license', { body: { find: ' irmao@igreja.com ' }, env, headers: admin });
    assert.deepEqual(await res.json(), { codes: [paid.code] });
    const none = await call('/admin/license', { body: { find: 'outro@igreja.com' }, env, headers: admin });
    assert.deepEqual(await none.json(), { codes: [] });
  });

  test('o dono renova à mão um código existente (pagamento pelo link fixo)', async () => {
    const env = makeEnv();
    const first = await (await call('/admin/license', { body: { plan: 'pro', email: 'a@b.com' }, env, headers: admin })).json();
    const res = await call('/admin/license', { body: { plan: 'pro', email: 'a@b.com', code: first.code.toLowerCase() }, env, headers: admin });
    const renewed = await res.json();
    assert.equal(renewed.code, first.code);
    assert.ok(Date.parse(renewed.expiresAt) > Date.parse(first.expiresAt));
  });

  test('renovar à mão com código inválido dá 400', async () => {
    const res = await call('/admin/license', { body: { plan: 'pro', code: 'xyz' }, env: makeEnv(), headers: admin });
    assert.equal(res.status, 400);
  });

  test('o dono revoga um código vazado', async () => {
    const env = makeEnv();
    const made = await (await call('/admin/license', { body: { plan: 'vitalicio' }, env, headers: admin })).json();
    const res = await call('/admin/license', { body: { revoke: made.code.toLowerCase() }, env, headers: admin });
    assert.deepEqual(await res.json(), { revoked: true });
    const gone = await call('/license', { body: { code: made.code }, env });
    assert.equal((await gone.json()).unknown, true);
  });

  test('buscar ou revogar sem o token dá 401', async () => {
    const env = makeEnv();
    assert.equal((await call('/admin/license', { body: { find: 'a@b.com' }, env })).status, 401);
    assert.equal((await call('/admin/license', { body: { revoke: 'ABCD-EFGH-JKMN-PQRS' }, env })).status, 401);
  });

  test('sem o token ou com token errado dá 401', async () => {
    const env = makeEnv();
    assert.equal((await call('/admin/license', { body: { plan: 'vitalicio' }, env })).status, 401);
    const res = await call('/admin/license', { body: { plan: 'vitalicio' }, env, headers: { Authorization: 'Bearer chute' } });
    assert.equal(res.status, 401);
  });

  test('sem ADMIN_TOKEN configurado ninguém entra', async () => {
    const env = makeEnv({ ADMIN_TOKEN: undefined });
    const res = await call('/admin/license', { body: { plan: 'vitalicio' }, env, headers: { Authorization: 'Bearer undefined' } });
    assert.equal(res.status, 401);
  });

  test('com o token certo gera um código Vitalício', async () => {
    const env = makeEnv();
    const res = await call('/admin/license', {
      body: { plan: 'vitalicio', email: 'convidado@igreja.com' },
      env,
      headers: { Authorization: 'Bearer token-admin' },
    });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.plan, 'vitalicio');
    assert.equal(data.expiresAt, null);
    assert.equal((await call('/license', { body: { code: data.code }, env })).status, 200);
  });
});
