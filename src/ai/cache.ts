/**
 * Guarda as últimas respostas da IA em memória. Pedir de novo as sugestões do mesmo texto
 * não gasta a cota da nuvem nem faz a pessoa esperar. Some quando o app fecha.
 */
const MAX_ENTRIES = 30;
const TTL_MS = 30 * 60 * 1000;

interface Entry {
  value: string;
  at: number;
}

const entries = new Map<string, Entry>();

/** Hash curto (FNV-1a de 32 bits) para não guardar o texto inteiro como chave. */
export function hashKey(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(36)}:${text.length}`;
}

/** Chave de um pedido: o mesmo texto para outro modelo do Ollama é outra resposta. */
export function requestKey(
  engine: { kind: string; config?: { url: string; model: string } },
  json: boolean,
  messages: unknown
): string {
  const model = engine.config ? `${engine.config.url}|${engine.config.model}` : '';
  return hashKey(JSON.stringify([engine.kind, model, json, messages]));
}

export function getCached(key: string, now = Date.now()): string | null {
  const entry = entries.get(key);
  if (!entry) return null;
  if (now - entry.at > TTL_MS) {
    entries.delete(key);
    return null;
  }
  // Usado agora: vai para o fim da fila (o mais antigo sai primeiro).
  entries.delete(key);
  entries.set(key, entry);
  return entry.value;
}

export function setCached(key: string, value: string, now = Date.now()): void {
  entries.delete(key);
  entries.set(key, { value, at: now });
  while (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
}

export function clearCache(): void {
  entries.clear();
}
