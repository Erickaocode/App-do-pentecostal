import { cloudUrl } from '../ai/cloudConfig';
import type { PlanId } from '../context/PlanContext';

/**
 * Conversa com a ponte sobre pagamento e licença. O app não vê dados de cartão: a pessoa paga
 * na página do PicPay, e a ponte confere o pagamento e entrega um código de licença.
 */

export type PaidPlan = Exclude<PlanId, 'base'>;

/** Licença guardada no aparelho (configuração `license`). */
export interface StoredLicense {
  code: string;
  plan: PaidPlan;
  /** null = Vitalício, não vence. */
  expiresAt: string | null;
  /** Última vez que a ponte confirmou a licença. */
  checkedAt: string;
}

export class BillingError extends Error {}

const PAID_PLANS: PaidPlan[] = ['premium', 'pro', 'vitalicio'];
const TIMEOUT_MS = 20_000;

/** Código digitado de qualquer jeito → ABCD-EFGH-JKMN-PQRS (a ponte confere o resto). */
export function formatCode(text: string): string | null {
  const chars = text.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z0-9]{16}$/.test(chars) ? (chars.match(/.{4}/g) as string[]).join('-') : null;
}

async function post(path: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(cloudUrl(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, data };
  } catch {
    throw new BillingError('Sem conexão. Confira a internet e tente de novo.');
  } finally {
    clearTimeout(timer);
  }
}

function failure(status: number, data: Record<string, unknown> | null): BillingError {
  const message = typeof data?.error === 'string' ? data.error : `Não foi possível concluir agora (${status}).`;
  return new BillingError(message);
}

function toLicense(code: string, data: Record<string, unknown> | null): StoredLicense | null {
  const plan = data?.plan as PaidPlan;
  if (!PAID_PLANS.includes(plan)) return null;
  const expiresAt = typeof data?.expiresAt === 'string' ? data.expiresAt : null;
  return { code, plan, expiresAt, checkedAt: new Date().toISOString() };
}

/** Cria a cobrança no PicPay. `code` renova a assinatura que a pessoa já tem. */
export async function startPayment(
  plan: PaidPlan,
  email: string,
  code?: string
): Promise<{ chargeId: string; checkoutUrl: string; claim: string }> {
  const { status, data } = await post('/pay/start', { plan, email, ...(code ? { code } : {}) });
  if (status !== 200) throw failure(status, data);
  const { chargeId, checkoutUrl, claim } = data ?? {};
  if (typeof chargeId !== 'string' || typeof checkoutUrl !== 'string' || typeof claim !== 'string') {
    throw new BillingError('Resposta inesperada do pagamento. Tente de novo.');
  }
  return { chargeId, checkoutUrl, claim };
}

/** O pagamento já caiu? Quando sim, traz a licença pronta para guardar. */
export async function paymentStatus(
  chargeId: string,
  claim: string
): Promise<{ status: 'pending' } | { status: 'refunded' } | { status: 'paid'; license: StoredLicense }> {
  const { status, data } = await post('/pay/status', { chargeId, claim });
  if (status !== 200) throw failure(status, data);
  if (data?.status === 'paid' && typeof data.code === 'string') {
    const license = toLicense(data.code, data);
    if (license) return { status: 'paid', license };
  }
  if (data?.status === 'refunded') return { status: 'refunded' };
  return { status: 'pending' };
}

/**
 * Confere um código na ponte. Vencido volta com a data (vale como Base); null = a ponte diz que o
 * código não existe. Qualquer outra falha (sem internet, rota errada) lança erro, e o app mantém
 * o código guardado: apagar por engano faria a pessoa perder o que pagou.
 */
export async function checkLicense(text: string): Promise<StoredLicense | null> {
  const code = formatCode(text);
  if (!code) return null;
  const { status, data } = await post('/license', { code });
  if (status === 404 && data?.unknown === true) return null;
  if (status !== 200) throw failure(status, data);
  const license = toLicense(code, data);
  if (!license) throw new BillingError('Resposta inesperada ao conferir o código. Tente de novo.');
  return license;
}
