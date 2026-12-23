/**
 * Provedores de IA da ponte. Hoje: Google Gemini (principal) e Workers AI, a IA da própria
 * Cloudflare (reserva, sem chave nova). A ordem vem de AI_PROVIDERS no wrangler.toml: trocar
 * para "workers-ai,gemini" faz o Workers AI virar o principal, sem mexer no app.
 */

const DEFAULT_WORKERS_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

/** Provedores na ordem de tentativa. Sem o binding AI, o Workers AI fica de fora. */
export function providerOrder(env) {
  const known = ['gemini', 'workers-ai'];
  const order = String(env.AI_PROVIDERS || 'gemini,workers-ai')
    .split(',')
    .map((p) => p.trim())
    .filter((p, i, all) => known.includes(p) && all.indexOf(p) === i);
  return order.filter((p) => p !== 'workers-ai' || (env.AI && typeof env.AI.run === 'function'));
}

/** Texto da resposta: modelos antigos devolvem {response}; os novos, o formato OpenAI. */
function answerText(result) {
  if (typeof result?.response === 'string') return result.response;
  if (result?.response && typeof result.response === 'object') return JSON.stringify(result.response);
  const content = result?.choices?.[0]?.message?.content;
  return typeof content === 'string' ? content : null;
}

/**
 * Uma resposta do Workers AI. Se o modelo não conseguir cumprir o modo JSON, tenta uma vez
 * sem ele (o app já sabe ler JSON no meio do texto).
 */
export async function workersAiChat(env, messages, { json = false, temperature = 0.6, maxTokens = 4000 } = {}) {
  const model = env.WORKERS_AI_MODEL || DEFAULT_WORKERS_AI_MODEL;
  const base = { messages, temperature, max_tokens: maxTokens };
  const attempts = json ? [{ ...base, response_format: { type: 'json_object' } }, base] : [base];
  for (const input of attempts) {
    try {
      const content = answerText(await env.AI.run(model, input));
      if (content) return { ok: true, content };
    } catch {
      // Cota do dia acabou, modelo fora ou JSON impossível: tenta o próximo jeito.
    }
  }
  // Falha do Workers AI não é necessariamente cota: quem chamou decide a mensagem.
  return { ok: false, status: 502, error: 'O EKS AI está fora do ar agora.' };
}
