import type { PlanId } from '../context/PlanContext';
import type { PaidPlan, StoredLicense } from './client';

/** Configurações do aparelho usadas pela assinatura. */
export const LICENSE_KEY = 'license';
/** Lista de pagamentos em andamento (versões antigas guardavam um só objeto). */
export const PENDING_PAYMENT_KEY = 'pendingPayment';

/** Pagamento iniciado e ainda não confirmado (para o "Já paguei" funcionar depois). */
export interface PendingPayment {
  chargeId: string;
  claim: string;
  plan: PaidPlan;
}

const PAID_PLANS: PaidPlan[] = ['premium', 'pro', 'vitalicio'];

/**
 * Plano que vale agora. A licença confirmada por último continua valendo sem internet até
 * vencer; vencida (ou nenhuma), é o Base.
 */
export function effectivePlan(license: StoredLicense | null, now: Date = new Date()): PlanId {
  if (!license) return 'base';
  // Data ilegível vira NaN, que nunca é maior que agora: conta como vencida.
  if (license.expiresAt && !(Date.parse(license.expiresAt) > now.getTime())) return 'base';
  return license.plan;
}

function parseObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

/** Licença guardada; texto estragado ou adulterado vira null. */
export function parseStoredLicense(raw: string | null): StoredLicense | null {
  const data = parseObject(raw);
  if (!data) return null;
  const { code, plan, expiresAt, checkedAt } = data;
  if (typeof code !== 'string' || typeof checkedAt !== 'string') return null;
  if (!PAID_PLANS.includes(plan as PaidPlan)) return null;
  if (expiresAt !== null && typeof expiresAt !== 'string') return null;
  return { code, plan: plan as PaidPlan, expiresAt, checkedAt };
}

export function parsePendingPayment(raw: string | null): PendingPayment | null {
  const data = parseObject(raw);
  if (!data) return null;
  const { chargeId, claim, plan } = data;
  if (typeof chargeId !== 'string' || typeof claim !== 'string' || !PAID_PLANS.includes(plan as PaidPlan)) {
    return null;
  }
  return { chargeId, claim, plan: plan as PaidPlan };
}

/** Lista guardada; aceita também o formato antigo, de um pagamento só. */
export function parsePendingPayments(raw: string | null): PendingPayment[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  const items = Array.isArray(data) ? data : [data];
  return items
    .map((item) => parsePendingPayment(JSON.stringify(item)))
    .filter((item): item is PendingPayment => item !== null);
}

/** Até quantos pagamentos em andamento o aparelho guarda. */
const MAX_PENDING = 5;

/**
 * Guarda mais um pagamento, sem apagar os outros: quem toca em "Assinar" duas vezes pode pagar
 * a primeira página, e o "Já paguei" precisa achar esse pagamento também.
 */
export function addPendingPayment(list: PendingPayment[], item: PendingPayment): PendingPayment[] {
  return [item, ...list.filter((p) => p.chargeId !== item.chargeId)].slice(0, MAX_PENDING);
}

type CheckResult = { status: 'pending' } | { status: 'refunded' } | { status: 'paid'; license: StoredLicense };

/**
 * Confere cada pagamento em andamento. Pagos trazem a licença; devolvidos saem da lista;
 * pendentes e os que não deu para conferir (sem internet) ficam para depois.
 */
export async function checkPendingPayments(
  list: PendingPayment[],
  check: (item: PendingPayment) => Promise<CheckResult>
): Promise<{ licenses: StoredLicense[]; remaining: PendingPayment[]; refunded: PendingPayment[]; failed: boolean }> {
  const licenses: StoredLicense[] = [];
  const remaining: PendingPayment[] = [];
  const refunded: PendingPayment[] = [];
  let failed = false;
  for (const item of list) {
    try {
      const result = await check(item);
      if (result.status === 'paid') licenses.push(result.license);
      else if (result.status === 'refunded') refunded.push(item);
      else remaining.push(item);
    } catch {
      failed = true;
      remaining.push(item);
    }
  }
  return { licenses, remaining, refunded, failed };
}

/** Código em uso, para os pedidos à ponte (o PlanContext mantém em dia). */
let activeCode: string | null = null;

export function setActiveLicenseCode(code: string | null): void {
  activeCode = code;
}

/** Cabeçalho que a ponte usa para liberar os recursos pagos. */
export function licenseHeader(): Record<string, string> {
  return activeCode ? { 'X-License': activeCode } : {};
}

/** A partir de quantos dias antes do vencimento a tela oferece "Renovar". */
const RENEW_WINDOW_MS = 5 * 24 * 60 * 60 * 1000;

/** Hora de renovar: mensal a 5 dias ou menos de vencer (ou já vencido). */
export function renewalDue(license: StoredLicense | null, now: Date = new Date()): boolean {
  if (!license?.expiresAt) return false;
  return Date.parse(license.expiresAt) - now.getTime() <= RENEW_WINDOW_MS;
}

const PLAN_RANK: Record<PaidPlan, number> = { premium: 1, pro: 2, vitalicio: 3 };

/**
 * O que o botão do plano faz, olhando a licença guardada (mesmo vencida):
 * - renew: mesmo plano, perto de vencer ou vencido; usa o mesmo código.
 * - buy: assina; com `code` quando já há licença (subir de plano, ou outro plano depois de vencer),
 *   para a pessoa continuar com um código só.
 * - current: é o plano atual e ainda não é hora de renovar.
 * - blocked: descer de plano antes de o atual vencer, ou qualquer mensal para quem tem Vitalício.
 */
export function purchaseFor(
  plan: PaidPlan,
  license: StoredLicense | null,
  now: Date = new Date()
): { action: 'renew' | 'buy'; code?: string } | { action: 'current' | 'blocked' } {
  if (!license) return { action: 'buy' };
  if (license.plan === 'vitalicio') return { action: plan === 'vitalicio' ? 'current' : 'blocked' };
  if (plan === license.plan) {
    return renewalDue(license, now) ? { action: 'renew', code: license.code } : { action: 'current' };
  }
  const active = effectivePlan(license, now) !== 'base';
  if (active && PLAN_RANK[plan] < PLAN_RANK[license.plan]) return { action: 'blocked' };
  return { action: 'buy', code: license.code };
}
