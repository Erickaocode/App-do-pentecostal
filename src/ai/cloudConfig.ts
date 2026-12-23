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
