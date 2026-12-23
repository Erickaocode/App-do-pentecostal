import type { PlanId } from '../context/PlanContext';
import type { PaidPlan, StoredLicense } from './client';

/** Configurações do aparelho usadas pela assinatura. */
export const LICENSE_KEY = 'license';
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
  if (license.expiresAt && Date.parse(license.expiresAt) <= now.getTime()) return 'base';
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
