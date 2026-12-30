/**
 * Rotas de pagamento e licença. Cada uma recebe (input, env, request) e devolve
 * [status, corpo]; o worker.js cuida de CORS, limite e resposta.
 *
 * Fluxo: o app chama /pay/start, a pessoa paga no PicPay e volta ao app, que pergunta
 * /pay/status. O PicPay também avisa em /pay/webhook. Nos dois casos a ponte CONFERE no
 * PicPay antes de criar a licença: nunca confia no que chega no pedido.
 *
 * KV LICENSES: charge:<id> → { plan, email, renew, claimHash, status, code?, granted?, expiresAt? }
 */
import {
  codesForEmail,
  findLicense,
  grantLicense,
  normalizeCode,
  PLAN_PRICES,
  reverseGrant,
  revokeLicense,
} from './license.js';
import { chargeStatus, closeCharge, createCharge, isChargeId, isConfigured, PaymentError } from './payments/picpay.js';

/** Para onde o PicPay manda a pessoa depois de pagar. */
const RETURN_URL = 'https://erickaocode.github.io/App-do-pentecostal/web/pago/';
/** Cobranças ficam guardadas por 90 dias (para "Já paguei" e para o suporte). */
const CHARGE_TTL_SECONDS = 90 * 24 * 60 * 60;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,150}\.[^\s@]{2,}$/;
const UNAVAILABLE = [503, { error: 'O pagamento ainda não está disponível. Tente em breve.' }];

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

/** Compara segredos sem revelar, pelo tempo de resposta, quantas letras acertou. */
function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

async function readCharge(env, id) {
  if (!isChargeId(id)) return null;
  const raw = await env.LICENSES.get(`charge:${id}`).catch(() => null);
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCharge(env, id, record) {
  return env.LICENSES.put(`charge:${id}`, JSON.stringify(record), { expirationTtl: CHARGE_TTL_SECONDS });
}

/**
 * Confere a cobrança no PicPay e, se foi paga, cria (ou renova) a licença uma vez só.
 * Cobrança já paga só volta ao PicPay quando `recheck` (aviso do PicPay): é assim que uma
 * devolução ou contestação tira o plano que aquele pagamento deu.
 */
async function settle(env, id, record, { recheck = false } = {}) {
  if (record.status === 'paid') {
    if (!recheck) return record;
    if ((await chargeStatus(env, id)) !== 'refunded') return record;
    await reverseGrant(env.LICENSES, { code: record.code, plan: record.plan });
    const updated = { ...record, status: 'refunded' };
    await saveCharge(env, id, updated);
    return updated;
  }
  const status = await chargeStatus(env, id);
  if (status === 'pending' || status === record.status) return record;
  if (status === 'refunded') {
    const updated = { ...record, status };
    await saveCharge(env, id, updated);
    return updated;
  }
  const license = await grantLicense(env.LICENSES, { plan: record.plan, email: record.email, code: record.renew });
  // `plan` é o que foi pago (a devolução desfaz esse); `granted`, o que ficou valendo no código.
  const updated = {
    ...record,
    status: 'paid',
    code: license.code,
    granted: license.plan,
    expiresAt: license.expiresAt,
  };
  await saveCharge(env, id, updated);
  await closeCharge(env, id);
  return updated;
}

function statusBody(record) {
  return record.status === 'paid'
    ? { status: 'paid', code: record.code, plan: record.granted ?? record.plan, expiresAt: record.expiresAt ?? null }
    : { status: record.status === 'refunded' ? 'refunded' : 'pending' };
}

async function payStart(input, env) {
  const plan = input?.plan;
  if (!Object.hasOwn(PLAN_PRICES, plan ?? '')) return [400, { error: 'Plano inválido.' }];
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (email.length > 120 || !EMAIL.test(email)) return [400, { error: 'Confira o e-mail.' }];
  let renew = null;
  if (input?.code !== undefined && input?.code !== null && input?.code !== '') {
    renew = normalizeCode(input.code);
    if (!renew) return [400, { error: 'Confira o código da assinatura.' }];
  }
  if (!env.LICENSES || !isConfigured(env)) return UNAVAILABLE;

  const claim = hex(crypto.getRandomValues(new Uint8Array(24)));
  let charge;
  try {
    charge = await createCharge(env, {
      plan,
      amountCents: PLAN_PRICES[plan],
      orderNumber: `${plan.slice(0, 3).toUpperCase()}${Date.now().toString(36).toUpperCase()}`,
      redirectUrl: RETURN_URL,
    });
  } catch (error) {
    return [502, { error: error instanceof PaymentError ? error.message : 'O PicPay não respondeu agora.' }];
  }
  await saveCharge(env, charge.id, {
    plan,
    email,
    renew,
    claimHash: await sha256(claim),
    status: 'pending',
    createdAt: new Date().toISOString(),
  });
  return [200, { chargeId: charge.id, checkoutUrl: charge.checkoutUrl, claim }];
}

async function payStatus(input, env) {
  if (!env.LICENSES) return UNAVAILABLE;
  const record = await readCharge(env, input?.chargeId);
  if (!record) return [404, { error: 'Pagamento não encontrado.' }];
  if (typeof input?.claim !== 'string' || !sameSecret(await sha256(input.claim), record.claimHash)) {
    return [403, { error: 'Este pagamento foi iniciado em outro aparelho.' }];
  }
  try {
    return [200, statusBody(await settle(env, input.chargeId, record))];
  } catch (error) {
    return [502, { error: error instanceof PaymentError ? error.message : 'Não foi possível conferir agora.' }];
  }
}

async function payWebhook(input, env, request) {
  if (!sameSecret(request.headers.get('authorization') ?? '', env.PICPAY_WEBHOOK_KEY ?? '')) {
    return [401, { error: 'Não autorizado.' }];
  }
  if (!env.LICENSES) return UNAVAILABLE;
  const charge = input?.data?.charge ?? {};
  // O aviso pode trazer o id em UUID e o link curto: procura a cobrança pelos dois.
  const candidates = [charge.paymentLinkId, String(charge.checkoutLink ?? '').split('/').filter(Boolean).pop()];
  let id = null;
  let record = null;
  for (const candidate of candidates) {
    record = await readCharge(env, candidate);
    if (record) {
      id = candidate;
      break;
    }
  }
  // Cobrança que não é deste app (ou já apagada): só confirma o recebimento.
  if (!record) return [200, { ok: true }];
  try {
    await settle(env, id, record, { recheck: true });
  } catch {
    // O PicPay não respondeu: o "Já paguei" do app confere de novo depois.
  }
  return [200, { ok: true }];
}

/**
 * Plano e vencimento do código, mesmo vencido (o app guarda para renovar com o mesmo código).
 * `unknown` separa "código não existe" de um 404 qualquer: só ele faz o app esquecer o código.
 */
async function licenseInfo(input, env) {
  if (!env.LICENSES) return UNAVAILABLE;
  const license = await findLicense(env.LICENSES, input?.code);
  return license ? [200, license] : [404, { error: 'Código não encontrado.', unknown: true }];
}

async function adminLicense(input, env, request) {
  const auth = request.headers.get('Authorization') ?? '';
  if (!env.ADMIN_TOKEN || !sameSecret(auth, `Bearer ${env.ADMIN_TOKEN}`)) return [401, { error: 'Não autorizado.' }];
  if (!env.LICENSES) return UNAVAILABLE;
  // { find: e-mail }: códigos da pessoa (suporte). { revoke: código }: apaga o código.
  if (typeof input?.find === 'string') return [200, { codes: await codesForEmail(env.LICENSES, input.find) }];
  if (typeof input?.revoke === 'string') return [200, { revoked: await revokeLicense(env.LICENSES, input.revoke) }];
  if (!Object.hasOwn(PLAN_PRICES, input?.plan ?? '')) return [400, { error: 'Plano inválido.' }];
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase().slice(0, 120) : '';
  // { code }: renova esse código (pagamento recebido pelo link fixo do PicPay).
  let code;
  if (input?.code !== undefined) {
    code = normalizeCode(input.code);
    if (!code) return [400, { error: 'Confira o código.' }];
  }
  return [200, await grantLicense(env.LICENSES, { plan: input.plan, email: email || undefined, code })];
}

/**
 * Rotas de cobrança. `external`: chamadas pelo PicPay ou pelo dono (sem o código do app);
 * `unlimited`: fora do limite por aparelho (os avisos do PicPay chegam em rajada).
 */
export const BILLING_ROUTES = {
  '/pay/start': { handler: payStart },
  '/pay/status': { handler: payStatus },
  '/pay/webhook': { handler: payWebhook, external: true, unlimited: true },
  '/license': { handler: licenseInfo },
  '/admin/license': { handler: adminLicense, external: true },
};
