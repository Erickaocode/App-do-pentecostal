// Links fixos do PicPay (modo manual: sem a API, o dono libera o código à mão).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { manualPaymentLink, PAYMENT_MODE } from '../src/billing/paymentLinks.ts';

describe('links fixos de pagamento', () => {
  test('cada plano abre o link que o dono criou no painel do PicPay', () => {
    assert.equal(manualPaymentLink('premium'), 'https://link.picpay.com/p/17979993046b2b4ac8cde9c');
    assert.equal(manualPaymentLink('pro'), 'https://link.picpay.com/p/17979993846b2b4b188d396');
    assert.equal(manualPaymentLink('vitalicio'), 'https://link.picpay.com/p/17979994896b2b4b81c6d03');
  });

  test('enquanto não há credenciais da API, o pagamento é manual', () => {
    assert.equal(PAYMENT_MODE, 'manual');
  });
});
