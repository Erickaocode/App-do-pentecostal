/**
 * Licenças das assinaturas. O app não tem login: quem paga recebe um código
 * (ex.: ABCD-EFGH-JKMN-PQRS), que vale em qualquer aparelho. Guardado no KV LICENSES:
 *   lic:<código> → { plan, email, expiresAt, createdAt }
 *   mail:<e-mail> → [códigos]   (para o dono achar o código de quem o perdeu)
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
 * 30 dias ao vencimento atual; depois de vencida, conta de agora. Devolve o plano que ficou valendo.
 */
export async function grantLicense(kv, { plan, email, code, now = new Date() }) {
  const existing = code ? await readRecord(kv, code) : null;
  // Vitalício em dia continua Vitalício: um link mensal antigo, pago depois, não pode tirá-lo.
  if (existing?.plan === 'vitalicio' && !existing.expiresAt && plan !== 'vitalicio') {
    return { code: existing.code, plan: 'vitalicio', expiresAt: null };
  }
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
  if (record.email) await rememberEmail(kv, record.email, finalCode);
  return { code: finalCode, plan, expiresAt };
}

async function rememberEmail(kv, email, code) {
  const codes = await codesForEmail(kv, email);
  if (!codes.includes(code)) await kv.put(`mail:${email}`, JSON.stringify([...codes, code].slice(-20)));
}

/** Códigos já emitidos para o e-mail. */
export async function codesForEmail(kv, email) {
  const key = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!key) return [];
  try {
    const list = JSON.parse((await kv.get(`mail:${key}`)) ?? '[]');
    return Array.isArray(list) ? list.filter((c) => typeof c === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Desfaz um pagamento devolvido ou contestado: mensal tira os 30 dias que ele deu; Vitalício
 * encerra agora. O código continua existindo (vencido), para a pessoa poder assinar de novo.
 */
export async function reverseGrant(kv, { code, plan, now = new Date() }) {
  const existing = await readRecord(kv, code);
  if (!existing) return;
  let expiresAt;
  if (plan === 'vitalicio') {
    expiresAt = now.toISOString();
  } else {
    // Um Vitalício comprado depois não perde nada por causa de um mensal devolvido.
    if (!existing.expiresAt) return;
    expiresAt = new Date(Date.parse(existing.expiresAt) - MONTH_MS).toISOString();
  }
  const { code: _code, ...record } = existing;
  await kv.put(`lic:${existing.code}`, JSON.stringify({ ...record, expiresAt }));
}

/** Apaga o código (ex.: vazou). O app que o tinha passa a esquecê-lo. */
export async function revokeLicense(kv, code) {
  const normalized = normalizeCode(code);
  if (!normalized || !(await readRecord(kv, normalized))) return false;
  await kv.delete(`lic:${normalized}`);
  return true;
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
