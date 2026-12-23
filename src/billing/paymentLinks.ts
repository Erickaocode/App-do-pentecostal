import type { PaidPlan } from './client';

/**
 * Como a aba Assinaturas cobra:
 * - 'manual': abre o link fixo do plano no PicPay; o dono vê o pagamento no painel, gera o código
 *   (POST /admin/license, ver ai-proxy/README.md) e manda para o e-mail usado no PicPay.
 * - 'auto': a ponte cria uma cobrança por compra e libera o código sozinha (precisa das
 *   credenciais da API do PicPay na ponte).
 */
export const PAYMENT_MODE: 'manual' | 'auto' = 'manual';

/** Links criados no painel do PicPay Empresas. Mudou o preço? Crie outro link e troque aqui. */
const MANUAL_LINKS: Record<PaidPlan, string> = {
  premium: 'https://link.picpay.com/p/17979993046b2b4ac8cde9c',
  pro: 'https://link.picpay.com/p/17979993846b2b4b188d396',
  vitalicio: 'https://link.picpay.com/p/17979994896b2b4b81c6d03',
};

export function manualPaymentLink(plan: PaidPlan): string {
  return MANUAL_LINKS[plan];
}
