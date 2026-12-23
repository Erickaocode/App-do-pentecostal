/**
 * Cobrança pelo PicPay Empresas, no produto "Link de pagamento" (Pix, cartão de crédito e
 * carteira PicPay). Documentação: developers-business.picpay.com/payment-link
 *
 * Para trocar de gateway (ex.: Mercado Pago), basta outro arquivo com as mesmas funções:
 * isConfigured, createCharge, chargeStatus e closeCharge.
 *
 * Credenciais (Painel PicPay Empresas → Integrações → "Link de pagamento" → Gerar Token):
 *   npx wrangler secret put PICPAY_CLIENT_ID
 *   npx wrangler secret put PICPAY_CLIENT_SECRET
 */

const DEFAULT_API = 'https://ecommerce-api.svc.picpay.com/v1';
const DEFAULT_TOKEN_URL = 'https://ecommerce-api.svc.picpay.com/oauth2/token';

/** O token do PicPay vale 5 minutos; reaproveita por 4 para não pedir um a cada cobrança. */
const TOKEN_TTL_MS = 4 * 60 * 1000;
let tokenCache = null;

const PLAN_NAMES = { premium: 'Premium (30 dias)', pro: 'Pro (30 dias)', vitalicio: 'Vitalício' };

/**
 * Id do link (vai no caminho da URL do PicPay): letras, números e traços, sem traço nas pontas.
 * O PicPay usa dois formatos: o do link curto (17979993046b2b4ac8cde9c) e um UUID, para onde
 * o link curto redireciona (52e354be-6e4b-42c5-957b-c3a90311e04e).
 */
const CHARGE_ID = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?$/;

export function isChargeId(id) {
  return typeof id === 'string' && CHARGE_ID.test(id);
}

export class PaymentError extends Error {}

export function clearTokenCache() {
  tokenCache = null;
}

export function isConfigured(env) {
  return Boolean(env.PICPAY_CLIENT_ID && env.PICPAY_CLIENT_SECRET);
}

async function accessToken(env, now = Date.now()) {
  if (tokenCache && tokenCache.clientId === env.PICPAY_CLIENT_ID && tokenCache.until > now) {
    return tokenCache.token;
  }
  const res = await fetch(env.PICPAY_TOKEN_URL || DEFAULT_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: env.PICPAY_CLIENT_ID,
      client_secret: env.PICPAY_CLIENT_SECRET,
    }),
  }).catch(() => null);
  const data = res?.ok ? await res.json().catch(() => null) : null;
  if (!data?.access_token) {
    throw new PaymentError(
      res && (res.status === 400 || res.status === 401)
        ? 'As credenciais do PicPay não foram aceitas.'
        : 'O PicPay não respondeu agora. Tente de novo em instantes.'
    );
  }
  tokenCache = { clientId: env.PICPAY_CLIENT_ID, token: data.access_token, until: now + TOKEN_TTL_MS };
  return data.access_token;
}

async function picpay(env, path, { method = 'GET', body } = {}) {
  const token = await accessToken(env);
  const res = await fetch(`${(env.PICPAY_API_BASE || DEFAULT_API).replace(/\/+$/, '')}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).catch(() => null);
  if (!res) throw new PaymentError('O PicPay não respondeu agora. Tente de novo em instantes.');
  const data = await res.json().catch(() => null);
  return { res, data };
}

/** Data de daqui a `days` dias, no formato do PicPay (AAAA-MM-DD). */
function dateIn(days, now = new Date()) {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Cria o link de pagamento. Devolve o id (para conferir depois) e o endereço para pagar. */
export async function createCharge(env, { plan, amountCents, orderNumber, redirectUrl }) {
  const { res, data } = await picpay(env, '/paymentlink/create', {
    method: 'POST',
    body: {
      charge: {
        name: `App do Pentecostal - ${PLAN_NAMES[plan] ?? plan}`,
        description: 'Assinatura do App do Pentecostal',
        order_number: String(orderNumber).slice(0, 15),
        redirect_url: redirectUrl,
        payment: { methods: ['BRCODE', 'CREDIT_CARD'], brcode_arrangements: ['PICPAY', 'PIX'] },
        amounts: { product: amountCents, delivery: 0 },
      },
      options: { allow_create_pix_key: true, card_max_installment_number: 1, expired_at: dateIn(2) },
    },
  });
  const link = typeof data?.link === 'string' ? data.link : '';
  const id = link.split('/').filter(Boolean).pop() ?? '';
  if (!res.ok || !CHARGE_ID.test(id)) {
    throw new PaymentError('O PicPay recusou a cobrança agora. Tente de novo mais tarde.');
  }
  return { id, checkoutUrl: link };
}

/** Situação da cobrança, conferida no próprio PicPay: 'paid', 'refunded' ou 'pending'. */
export async function chargeStatus(env, id) {
  if (!CHARGE_ID.test(String(id))) throw new PaymentError('Cobrança inválida.');
  const { res, data } = await picpay(env, `/paymentlink/${id}/transactions`);
  if (!res.ok) throw new PaymentError('Não foi possível conferir o pagamento agora.');
  const statuses = (Array.isArray(data?.transactions) ? data.transactions : []).map((t) => String(t?.status));
  if (statuses.includes('PAYED')) return 'paid';
  if (statuses.some((s) => s === 'REFUNDED' || s === 'PARTREFUNDED')) return 'refunded';
  return 'pending';
}

/** Desativa o link depois de pago: um link do PicPay aceitaria outros pagamentos. */
export async function closeCharge(env, id) {
  if (!CHARGE_ID.test(String(id))) return;
  await picpay(env, `/paymentlink/${id}/inactive`, { method: 'POST' }).catch(() => {});
}
