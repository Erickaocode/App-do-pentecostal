// Adaptador do PicPay (Link de pagamento). O PicPay é simulado: nada sai para a internet.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { chargeStatus, clearTokenCache, closeCharge, createCharge, isConfigured } from '../ai-proxy/payments/picpay.js';

const env = { PICPAY_CLIENT_ID: 'id-teste', PICPAY_CLIENT_SECRET: 'segredo-teste' };
const realFetch = globalThis.fetch;
let calls;

/** PicPay de mentira: `routes` diz o que responder para cada caminho. */
function mockPicpay(routes) {
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(String(url)).pathname;
    calls.push({ path, init, body: init.body ? JSON.parse(init.body) : null });
    const handler = routes[path];
    if (!handler) throw new Error(`pedido inesperado: ${path}`);
    const { status = 200, body = {} } = typeof handler === 'function' ? handler() : handler;
    return new Response(JSON.stringify(body), { status });
  };
}

const token = { body: { access_token: 'tok', expires_in: 300, token_type: 'Bearer' } };

beforeEach(() => clearTokenCache());
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('PicPay: configuração', () => {
  test('sem as duas credenciais não está configurado', () => {
    assert.equal(isConfigured({}), false);
    assert.equal(isConfigured({ PICPAY_CLIENT_ID: 'x' }), false);
    assert.equal(isConfigured(env), true);
  });
});

describe('PicPay: cobrança', () => {
  test('cria o link com Pix e cartão, valor em centavos', async () => {
    mockPicpay({
      '/oauth2/token': token,
      '/v1/paymentlink/create': {
        status: 201,
        body: { link: 'https://link.picpay.com/p/1688060808649dc38881cdc', status: 'active' },
      },
    });
    const charge = await createCharge(env, {
      plan: 'pro',
      amountCents: 4990,
      orderNumber: 'PRO-12345678901234567',
      redirectUrl: 'https://exemplo.test/pago/',
    });
    assert.deepEqual(charge, { id: '1688060808649dc38881cdc', checkoutUrl: 'https://link.picpay.com/p/1688060808649dc38881cdc' });
    const [auth, create] = calls;
    assert.deepEqual(auth.body, { grant_type: 'client_credentials', client_id: 'id-teste', client_secret: 'segredo-teste' });
    assert.equal(create.init.headers.Authorization, 'Bearer tok');
    assert.equal(create.body.charge.amounts.product, 4990);
    assert.deepEqual(create.body.charge.payment.methods, ['BRCODE', 'CREDIT_CARD']);
    assert.deepEqual(create.body.charge.payment.brcode_arrangements, ['PICPAY', 'PIX']);
    assert.equal(create.body.options.card_max_installment_number, 1);
    assert.ok(create.body.charge.order_number.length <= 15);
    assert.equal(create.body.charge.redirect_url, 'https://exemplo.test/pago/');
  });

  test('reaproveita o token por alguns minutos', async () => {
    mockPicpay({
      '/oauth2/token': token,
      '/v1/paymentlink/abc/transactions': { body: { transactions: [] } },
    });
    await chargeStatus(env, 'abc');
    await chargeStatus(env, 'abc');
    assert.equal(calls.filter((c) => c.path === '/oauth2/token').length, 1);
  });

  test('erro do PicPay vira mensagem em português', async () => {
    mockPicpay({
      '/oauth2/token': token,
      '/v1/paymentlink/create': { status: 422, body: { message: 'Seller conta liquidação não é elegível para pix' } },
    });
    await assert.rejects(
      createCharge(env, { plan: 'pro', amountCents: 4990, orderNumber: 'X', redirectUrl: 'https://x.test' }),
      /PicPay recusou a cobrança/
    );
  });

  test('credencial errada vira mensagem em português', async () => {
    mockPicpay({ '/oauth2/token': { status: 401, body: { error: 'invalid_client' } } });
    await assert.rejects(chargeStatus(env, 'abc'), /credenciais do PicPay/);
  });
});

describe('PicPay: situação da cobrança', () => {
  const withTransactions = (transactions) =>
    mockPicpay({ '/oauth2/token': token, '/v1/paymentlink/abc/transactions': { body: { transactions } } });

  test('transação paga → paid', async () => {
    withTransactions([{ id: 't1', status: 'PAYED', amount: 4990 }]);
    assert.equal(await chargeStatus(env, 'abc'), 'paid');
  });

  test('só devolvida → refunded', async () => {
    withTransactions([{ id: 't1', status: 'REFUNDED' }, { id: 't2', status: 'PARTREFUNDED' }]);
    assert.equal(await chargeStatus(env, 'abc'), 'refunded');
  });

  test('nada pago ainda → pending', async () => {
    withTransactions([{ id: 't1', status: 'PENDING' }, { id: 't2', status: 'DENIED' }]);
    assert.equal(await chargeStatus(env, 'abc'), 'pending');
    withTransactions([]);
    assert.equal(await chargeStatus(env, 'abc'), 'pending');
  });

  test('id estranho nem chega ao PicPay', async () => {
    mockPicpay({});
    await assert.rejects(chargeStatus(env, '../admin'), /Cobrança inválida/);
    await assert.rejects(chargeStatus(env, '-abc'), /Cobrança inválida/);
    await assert.rejects(chargeStatus(env, 'a.b'), /Cobrança inválida/);
  });

  test('id em UUID (o link curto do PicPay redireciona para ele) é aceito', async () => {
    const uuid = '52e354be-6e4b-42c5-957b-c3a90311e04e';
    mockPicpay({ '/oauth2/token': token, [`/v1/paymentlink/${uuid}/transactions`]: { body: { transactions: [{ status: 'PAYED' }] } } });
    assert.equal(await chargeStatus(env, uuid), 'paid');
  });

  test('fechar o link depois de pago', async () => {
    mockPicpay({ '/oauth2/token': token, '/v1/paymentlink/abc/inactive': { body: {} } });
    await closeCharge(env, 'abc');
    assert.equal(calls[1].init.method, 'POST');
  });
});
