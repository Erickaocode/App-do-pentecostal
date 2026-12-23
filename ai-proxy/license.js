/**
 * Licenças das assinaturas. O app não tem login: quem paga recebe um código
 * (ex.: ABCD-EFGH-JKMN-PQRS), que vale em qualquer aparelho. Guardado no KV LICENSES:
 *   lic:<código> → { plan, email, expiresAt, createdAt }
 */

/** Preços em centavos (os mesmos da aba Assinaturas). */
export const PLAN_PRICES = { premium: 1990, pro: 4990, vitalicio: 49700 };

/** Planos mensais duram 30 dias; o Vitalício não vence. */
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/** Sem 0/O e 1/I, que se confundem na hora de digitar. 32 letras: cada byte sorteado serve. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const RANK = { base: 0, premium: 1, pro: 2, vitalicio: 2 };

/** O plano libera o que `need` pede? Vitalício libera o mesmo que o Pro. */
export function planAllows(plan, need) {
  return (RANK[plan] ?? 0) >= RANK[need];
}

export function newLicenseCode(random = (bytes) => crypto.getRandomValues(bytes)) {
  const bytes = random(new Uint8Array(16));
  const chars = Array.from(bytes, (b) => ALPHABET[b & 31]).join('');
  return chars.match(/.{4}/g).join('-');
}

/** Código como a pessoa digitou → formato certo; null se não pode ser um código. */
export function normalizeCode(text) {
  if (typeof text !== 'string') return null;
  const chars = text.toUpperCase().replace(/[\s-]/g, '');
  if (chars.length !== 16 || [...chars].some((c) => !ALPHABET.includes(c))) return null;
  return chars.match(/.{4}/g).join('-');
}

async function readRecord(kv, code) {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  try {
    const raw = await kv.get(`lic:${normalized}`);
    return raw ? { code: normalized, ...JSON.parse(raw) } : null;
  } catch {
    return null;
  }
}

/**
 * Cria a licença, ou renova a de `code` quando ela existe. Renovar antes de vencer soma
 * 30 dias ao vencimento atual; depois de vencida, conta de agora.
 */
export async function grantLicense(kv, { plan, email, code, now = new Date() }) {
  const existing = code ? await readRecord(kv, code) : null;
  const finalCode = existing?.code ?? newLicenseCode();
  let expiresAt = null;
  if (plan !== 'vitalicio') {
    const current = existing?.expiresAt ? Date.parse(existing.expiresAt) : 0;
    const start = existing?.plan !== 'vitalicio' && current > now.getTime() ? current : now.getTime();
    expiresAt = new Date(start + MONTH_MS).toISOString();
  }
  const record = {
    plan,
    email: email ?? existing?.email ?? '',
    expiresAt,
    createdAt: existing?.createdAt ?? now.toISOString(),
  };
  await kv.put(`lic:${finalCode}`, JSON.stringify(record));
  return { code: finalCode, plan, expiresAt };
}

/** Licença que existe, em dia ou vencida: { plan, expiresAt }; inexistente: null. */
export async function findLicense(kv, code) {
  const record = await readRecord(kv, code);
  if (!record || !(record.plan in PLAN_PRICES)) return null;
  return { plan: record.plan, expiresAt: record.expiresAt ?? null };
}

/** Licença em dia: { plan, expiresAt }; vencida ou inexistente: null. */
export async function readLicense(kv, code, now = new Date()) {
  const license = await findLicense(kv, code);
  if (!license) return null;
  if (license.expiresAt && Date.parse(license.expiresAt) <= now.getTime()) return null;
  return license;
}
