import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '../db/userQueries';
import { getCached, requestKey, setCached } from './cache';
import { cloudChatBody, type AiTask } from './cloudRequest';
import { asText, loadOllamaConfig, ollamaChat, OllamaError, type ChatMessage, type OllamaConfig } from './ollama';

/**
 * Endereço da ponte da IA na nuvem (Cloudflare Worker em ai-proxy/).
 * Vazio = IA na nuvem desligada no app (sobra o Ollama e o modo básico).
 */
export const CLOUD_AI_URL = 'https://pentecostal-ia.app-do-pentecostal.workers.dev';

/** Código do app para a ponte (o mesmo APP_KEY de ai-proxy/wrangler.toml). */
const CLOUD_APP_KEY = 'fJ0Nu_trUGqli34C';

/** Endereço de uma rota da ponte, já com o código do app. */
export function cloudUrl(path: string): string {
  return `${CLOUD_AI_URL.replace(/\/+$/, '')}${path}?app=${CLOUD_APP_KEY}`;
}

const CLOUD_TIMEOUT_MS = 60_000;
const MODE_KEY = 'ai_mode';
const CONSENT_KEY = 'ai_cloud_consent';
const STYLE_KEY = 'ai_style';

export type AiMode = 'cloud' | 'ollama' | 'off';

/**
 * Quem responde quando o app pede ajuda à IA. Na nuvem, `backup` é o Ollama da pessoa (se
 * ela configurou um): ele assume quando o EKS AI na nuvem não responde ou fica sem cota.
 */
export type AiEngine =
  | { kind: 'cloud'; backup?: OllamaConfig }
  | { kind: 'ollama'; config: OllamaConfig };

export const cloudAvailable = CLOUD_AI_URL.length > 0;

export class AiError extends Error {}

export async function loadAiMode(db: SQLiteDatabase): Promise<AiMode> {
  const saved = (await getSetting(db, MODE_KEY)) as AiMode | null;
  if (saved === 'cloud' || saved === 'ollama' || saved === 'off') return saved;
  // Quem já tinha ligado o Ollama continua com ele; o resto começa com a nuvem.
  if (await loadOllamaConfig(db)) return 'ollama';
  return cloudAvailable ? 'cloud' : 'off';
}

export function saveAiMode(db: SQLiteDatabase, mode: AiMode): Promise<void> {
  return setSetting(db, MODE_KEY, mode);
}

/** A pessoa já aceitou que o texto vá para a IA na nuvem? */
export async function hasCloudConsent(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, CONSENT_KEY)) === 'yes';
}

export function saveCloudConsent(db: SQLiteDatabase): Promise<void> {
  return setSetting(db, CONSENT_KEY, 'yes');
}

/** "Escrever no meu estilo": a IA lê trechos das anotações antigas da pessoa. */
export async function loadStyleEnabled(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, STYLE_KEY)) === 'yes';
}

export function saveStyleEnabled(db: SQLiteDatabase, enabled: boolean): Promise<void> {
  return setSetting(db, STYLE_KEY, enabled ? 'yes' : 'no');
}

/** O motor certo para o modo escolhido (null = só o modo básico, sem IA). */
export async function loadAiEngine(db: SQLiteDatabase): Promise<AiEngine | null> {
  const mode = await loadAiMode(db);
  if (mode === 'ollama') {
    const config = await loadOllamaConfig(db);
    return config ? { kind: 'ollama', config } : null;
  }
  if (mode === 'cloud' && cloudAvailable) {
    const backup = await loadOllamaConfig(db).catch(() => null);
    return backup ? { kind: 'cloud', backup } : { kind: 'cloud' };
  }
  return null;
}

/** O EKS AI na nuvem está respondendo? Devolve o modelo em uso, ou null se estiver fora. */
export async function checkCloudHealth(): Promise<string | null> {
  if (!cloudAvailable) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${CLOUD_AI_URL.replace(/\/+$/, '')}/health`, { signal: controller.signal });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; model?: string } | null;
    return res.ok && data?.ok ? data.model ?? 'online' : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function engineLabel(engine: AiEngine): string {
  return engine.kind === 'cloud' ? 'EKS AI' : `EKS AI via Ollama (${engine.config.model})`;
}

/** Falhas passageiras (ponte sobrecarregada ou rede caindo) merecem mais uma tentativa. */
const RETRY_STATUS = new Set([502, 503, 504]);
const RETRY_DELAY_MS = 1200;

class RetriableError extends AiError {}

type CloudOptions = { json?: boolean; temperature?: number; task?: AiTask };

async function cloudChat(messages: ChatMessage[], options: CloudOptions): Promise<string> {
  try {
    return await cloudChatOnce(messages, options);
  } catch (error) {
    if (!(error instanceof RetriableError)) throw error;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return cloudChatOnce(messages, options);
  }
}

async function cloudChatOnce(messages: ChatMessage[], options: CloudOptions): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS);
  try {
    const res = await fetch(cloudUrl('/chat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cloudChatBody(messages, options)),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as { content?: unknown; error?: unknown } | null;
    if (!res.ok) {
      const message = asText(data?.error) || `O EKS AI respondeu com erro (${res.status}).`;
      throw RETRY_STATUS.has(res.status) ? new RetriableError(message) : new AiError(message);
    }
    return asText(data?.content);
  } catch (error) {
    if (error instanceof AiError) throw error;
    if ((error as Error)?.name === 'AbortError') throw new AiError('O EKS AI demorou demais para responder.');
    throw new RetriableError('Sem conexão com o EKS AI. Confira a internet.');
  } finally {
    clearTimeout(timer);
  }
}

/** Uma resposta completa da IA escolhida. */
export async function aiChat(
  engine: AiEngine,
  messages: ChatMessage[],
  options: {
    json?: boolean;
    temperature?: number;
    /** Avisa quem respondeu de fato: a nuvem ou o Ollama (inclusive o reserva). */
    onAnswered?: (via: 'cloud' | 'ollama') => void;
    /** Repete a resposta guardada para o mesmo pedido (não chama `onAnswered` nem gasta cota). */
    cache?: boolean;
    /** Na nuvem, vai a tarefa e a ponte monta o pedido; o Ollama usa `messages`. */
    task?: AiTask;
  } = {}
): Promise<string> {
  const { onAnswered, cache, ...chatOptions } = options;
  const key = cache ? requestKey(engine, chatOptions.json ?? false, messages) : null;
  const saved = key ? getCached(key) : null;
  if (saved !== null) return saved;
  const answer = await answerWith(engine, messages, chatOptions, onAnswered);
  if (key && answer.trim()) setCached(key, answer);
  return answer;
}

/** O Ollama não conhece as tarefas: recebe só o formato e a temperatura. */
function ollamaOptions({ json, temperature }: CloudOptions): { json?: boolean; temperature?: number } {
  return { json, temperature };
}

async function answerWith(
  engine: AiEngine,
  messages: ChatMessage[],
  chatOptions: CloudOptions,
  onAnswered?: (via: 'cloud' | 'ollama') => void
): Promise<string> {
  if (engine.kind === 'ollama') {
    try {
      const answer = await ollamaChat(engine.config, messages, ollamaOptions(chatOptions));
      onAnswered?.('ollama');
      return answer;
    } catch (error) {
      throw new AiError(error instanceof OllamaError ? error.message : 'O Ollama não respondeu.');
    }
  }
  try {
    const answer = await cloudChat(messages, chatOptions);
    onAnswered?.('cloud');
    return answer;
  } catch (error) {
    if (!engine.backup) throw error;
    try {
      const answer = await ollamaChat(engine.backup, messages, ollamaOptions(chatOptions));
      onAnswered?.('ollama');
      return answer;
    } catch {
      throw error; // a mensagem que vale é a da nuvem
    }
  }
}
