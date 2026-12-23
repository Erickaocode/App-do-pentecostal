/**
 * Ponte da IA do App do Pentecostal (Cloudflare Worker).
 *
 * O app manda { messages, json } para POST /chat; a ponte acrescenta a chave secreta e
 * repassa para uma API no padrão OpenAI (hoje o Google Gemini, o mesmo cérebro do EKS AI). Assim a chave nunca fica
 * dentro do app, e trocar de provedor é só mudar AI_BASE_URL / AI_MODEL no wrangler.toml.
 *
 * Nada é guardado aqui: a ponte não grava nem registra o texto das anotações.
 */

import { rateLimitKey } from './limits.js';
import { providerOrder, workersAiChat } from './providers.js';
import { buildTaskMessages } from './tasks.js';
import { BILLING_ROUTES } from './billing.js';
import { planAllows, readLicense } from './license.js';

const MAX_INPUT_CHARS = 14000;
const MAX_OUTPUT_TOKENS = 4000;

/** Sites que podem chamar a ponte pelo navegador. O app de celular não manda "Origin". */
const ALLOWED_ORIGINS = [
  'https://erickaocode.github.io',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
];

function corsHeaders(origin) {
  const allowed =
    !origin ||
    ALLOWED_ORIGINS.includes(origin) ||
    // App do computador: servidor local em porta variável.
    /^http:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
    // Testes na rede de casa/igreja (ex.: iPhone abrindo http://192.168.x.x:8081).
    /^http:\/\/192\.168\.\d+\.\d+(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': allowed && origin ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-File-Name, X-License',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    allowed: String(allowed),
  };
}

/** Pedidos de texto (/chat e /pdf/ask) nunca passam disso. */
const MAX_JSON_BYTES = 64 * 1024;

/**
 * Lê o corpo até `maxBytes` e para de receber assim que passa (mesmo sem Content-Length,
 * num envio em pedaços). Devolve null quando o corpo é grande demais.
 * Com o tamanho anunciado, guarda tudo num espaço só, reservado de uma vez: juntar os pedaços
 * no fim usaria o dobro da memória (um PDF de 50 MB passaria do limite do Worker).
 */
async function readLimited(request, maxBytes, sizeHint = 0) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  let buffer = sizeHint > 0 && sizeHint <= maxBytes ? new Uint8Array(sizeHint) : null;
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total + value.byteLength > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    if (buffer && total + value.byteLength <= buffer.byteLength) {
      buffer.set(value, total);
    } else {
      // Veio mais do que o anunciado: segue juntando os pedaços do jeito comum.
      if (buffer) chunks.push(buffer.subarray(0, total));
      buffer = null;
      chunks.push(value);
    }
    total += value.byteLength;
  }
  if (buffer) return buffer.subarray(0, total);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** JSON do corpo com limite de tamanho: undefined = grande demais; null = não é JSON. */
async function readJson(request) {
  const bytes = await readLimited(request, MAX_JSON_BYTES).catch(() => new Uint8Array(0));
  if (bytes === null) return undefined;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

const PRO_ONLY = 'Recurso do plano Pro. Assine na aba Assinaturas.';
const PREMIUM_ONLY = 'Recurso dos planos pagos. Assine na aba Assinaturas.';

/**
 * A licença do cabeçalho X-License libera o recurso? Só confere com REQUIRE_LICENSE = "true":
 * até lá (convidados sem código, APKs antigos) tudo segue liberado como antes.
 */
async function licenseAllows(env, request, need) {
  if (env.REQUIRE_LICENSE !== 'true') return true;
  if (!env.LICENSES) return false;
  const license = await readLicense(env.LICENSES, request.headers.get('X-License'));
  return Boolean(license && planAllows(license.plan, need));
}

/** O aparelho (IP ou faixa IPv6) passou do limite de pedidos? */
async function overLimit(limiter, request) {
  if (!limiter) return false;
  const { success } = await limiter.limit({ key: rateLimitKey(request.headers.get('CF-Connecting-IP')) });
  return !success;
}

function reply(status, body, cors) {
  const { allowed: _ignored, ...headers } = cors;
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request.headers.get('Origin'));

    if (request.method === 'OPTIONS') return reply(204, null, cors);
    if (url.pathname === '/health') return reply(200, { ok: true, model: env.AI_MODEL }, cors);
    const pdfRoute = PDF_ROUTES[url.pathname];
    const billing = BILLING_ROUTES[url.pathname];
    if ((url.pathname !== '/chat' && !pdfRoute && !billing) || request.method !== 'POST') {
      return reply(404, { error: 'Não encontrado.' }, cors);
    }
    if (cors.allowed !== 'true') return reply(403, { error: 'Origem não permitida.' }, cors);
    // Código do app: um código errado nunca passa; pedido sem código só passa enquanto
    // REQUIRE_APP_KEY for "false" (transição para os APKs antigos).
    const appKey = url.searchParams.get('app');
    if (!billing?.external && env.APP_KEY && (appKey ? appKey !== env.APP_KEY : env.REQUIRE_APP_KEY === 'true')) {
      return reply(403, { error: 'Atualize o App do Pentecostal para usar o EKS AI.' }, cors);
    }

    // Pagamento e licença: não dependem da chave da IA.
    if (billing) {
      if (!billing.unlimited && (await overLimit(env.LIMITER, request))) {
        return reply(429, { error: 'Muitos pedidos seguidos. Espere um minuto e tente de novo.' }, cors);
      }
      const input = await readJson(request);
      if (input === undefined) return reply(413, { error: 'Pedido grande demais.' }, cors);
      const [status, body] = await billing.handler(input, env, request);
      return reply(status, body, cors);
    }
    // Sem a chave do Gemini, só segue quem pode usar o Workers AI (as rotas de livro precisam dela).
    if (!env.AI_API_KEY && (pdfRoute || !providerOrder(env).includes('workers-ai'))) {
      return reply(500, { error: 'A ponte está sem a chave da IA.' }, cors);
    }

    // Limite por aparelho (IP) para ninguém gastar a cota gratuita de todo mundo.
    if (await overLimit(env.LIMITER, request)) {
      return reply(429, { error: 'Muitos pedidos seguidos. Espere um minuto e tente de novo.' }, cors);
    }

    // Envio de livro pesa mais (até 50 MB e espaço no Google): tem limite próprio, mais rígido.
    if (url.pathname === '/pdf' && env.PDF_LIMITER) {
      const ip = rateLimitKey(request.headers.get('CF-Connecting-IP'));
      const { success } = await env.PDF_LIMITER.limit({ key: ip });
      if (!success) {
        return reply(429, { error: 'Muitos livros enviados seguidos. Espere alguns minutos.' }, cors);
      }
    }

    if (pdfRoute) {
      if (!(await licenseAllows(env, request, 'pro'))) return reply(402, { error: PRO_ONLY }, cors);
      return pdfRoute(request, env, cors);
    }

    const input = await readJson(request);
    if (input === undefined) return reply(413, { error: 'Texto grande demais para a IA.' }, cors);
    if (input === null) return reply(400, { error: 'Pedido inválido.' }, cors);
    // Formato novo: a tarefa (a ponte monta o pedido). O antigo, com as mensagens prontas, só
    // passa enquanto REQUIRE_TASKS for "false" (APKs antigos ainda em uso).
    if (input?.task === undefined && env.REQUIRE_TASKS === 'true') {
      return reply(400, { error: 'Atualize o App do Pentecostal para usar o EKS AI.' }, cors);
    }
    const messages = input?.task !== undefined
      ? buildTaskMessages(input.task, input.input) ?? []
      : Array.isArray(input?.messages)
      ? input.messages
          .filter((m) => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string')
          // O app manda no máximo uma instrução de sistema, sempre a primeira: outras são abuso.
          .filter((m, i) => m.role !== 'system' || i === 0)
          .slice(0, 8)
      : [];
    const size = messages.reduce((n, m) => n + m.content.length, 0);
    if (messages.length === 0) return reply(400, { error: 'Pedido sem mensagens.' }, cors);
    // Esboço é do Pro; sugestões, do Premium para cima (só com REQUIRE_LICENSE ligado).
    const need = input.task === 'outline' ? 'pro' : 'premium';
    if (!(await licenseAllows(env, request, need))) {
      return reply(402, { error: need === 'pro' ? PRO_ONLY : PREMIUM_ONLY }, cors);
    }
    if (size > MAX_INPUT_CHARS) return reply(413, { error: 'Texto grande demais para a IA.' }, cors);

    const temperature =
      typeof input.temperature === 'number' ? Math.min(Math.max(input.temperature, 0), 1.2) : 0.6;
    const options = { json: !!input.json, temperature, maxTokens: MAX_OUTPUT_TOKENS };

    // Cada provedor na ordem do AI_PROVIDERS; o primeiro que responder vale.
    let sawQuota = false;
    let failure = null;
    for (const provider of providerOrder(env)) {
      const result =
        provider === 'gemini' ? await geminiChat(env, messages, options) : await workersAiChat(env, messages, options);
      if (result.ok) return reply(200, { content: result.content }, cors);
      if (result.quota) sawQuota = true;
      else failure ??= result;
    }
    // Se algum bateu na cota, é isso que a pessoa precisa saber.
    if (sawQuota) {
      return reply(429, { error: 'O EKS AI atingiu o limite gratuito por agora. Tente mais tarde.' }, cors);
    }
    return reply(failure?.status ?? 502, { error: failure?.error ?? 'O EKS AI está fora do ar agora.' }, cors);
  },
};

/**
 * Pedido ao Gemini (API no padrão OpenAI), com o modelo principal e as reservas: se a cota de
 * um acabar (429), ele estiver sobrecarregado (503) ou sumir (404), tenta o próximo. No Gemini
 * cada modelo tem a sua própria cota gratuita.
 */
async function geminiChat(env, messages, { json, temperature, maxTokens }) {
  if (!env.AI_API_KEY) return { ok: false, status: 500, error: 'A ponte está sem a chave da IA.' };
  let upstream = null;
  // Se algum modelo bateu na cota, é isso que vale, mesmo que um reserva depois falhe por
  // outro motivo (ex.: modelo aposentado, 404).
  let sawQuota = false;
  for (const model of geminiModels(env)) {
    const res = await fetch(`${env.AI_BASE_URL.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.AI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        // Gemini "pensa" antes de responder e isso gasta o limite da resposta.
        ...(env.AI_REASONING_EFFORT ? { reasoning_effort: env.AI_REASONING_EFFORT } : {}),
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      }),
    }).catch(() => null);
    if (!res) continue;
    upstream = res;
    if (res.status === 429) sawQuota = true;
    if (![404, 429, 500, 503].includes(res.status)) break;
  }

  const retriable = !upstream || [404, 429, 500, 503].includes(upstream.status);
  if (sawQuota && retriable) return { ok: false, quota: true };
  if (!upstream) return { ok: false, status: 502, error: 'O EKS AI está fora do ar agora.' };
  if (!upstream.ok) return { ok: false, status: 502, error: `O EKS AI respondeu com erro (${upstream.status}).` };
  const data = await upstream.json().catch(() => null);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return { ok: false, status: 502, error: 'Resposta inesperada do EKS AI.' };
  return { ok: true, content };
}

// ---------------------------------------------------------------------------
// Livros em PDF: a pessoa manda o PDF uma vez (POST /pdf) e depois faz quantas perguntas
// quiser sobre ele (POST /pdf/ask). O arquivo fica no Google (Files API do Gemini) e é
// apagado sozinho em 48 horas, ou antes, quando o app chama POST /pdf/delete.
// ---------------------------------------------------------------------------

const GEMINI_API = 'https://generativelanguage.googleapis.com';
/** Limite do Gemini para PDF: 50 MB e até 1.000 páginas. */
const MAX_PDF_BYTES = 50 * 1024 * 1024;
const MAX_PDF_PROMPT_CHARS = 30000;
/** Instruções do app para o livro (~1 mil caracteres + perfil): acima disso é abuso da ponte. */
const MAX_PDF_SYSTEM_CHARS = 4000;
/** Conversa sobre o livro: até 6 mensagens anteriores (perguntas e respostas). */
const MAX_PDF_HISTORY = 6;
const MAX_PDF_OUTPUT_TOKENS = 8192;
const FILE_NAME = /^files\/[a-z0-9-]{1,64}$/;

function geminiModels(env) {
  return [env.AI_MODEL, ...String(env.AI_FALLBACK_MODELS || '').split(',')]
    .map((m) => m && m.trim())
    .filter(Boolean);
}

async function uploadPdf(request, env, cors) {
  // Recusa pelo tamanho anunciado antes de receber o arquivo inteiro.
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > MAX_PDF_BYTES) {
    return reply(413, { error: 'O PDF passa de 50 MB. Tente uma versão menor do livro.' }, cors);
  }
  // Para de receber assim que passa de 50 MB, mesmo num envio sem Content-Length.
  const bytes = await readLimited(request, MAX_PDF_BYTES, declared).catch(() => new Uint8Array(0));
  if (bytes === null) {
    return reply(413, { error: 'O PDF passa de 50 MB. Tente uma versão menor do livro.' }, cors);
  }
  if (bytes.byteLength === 0) return reply(400, { error: 'Nenhum PDF recebido.' }, cors);
  // Todo PDF começa com "%PDF".
  const head = bytes.subarray(0, 4);
  if (String.fromCharCode(...head) !== '%PDF') {
    return reply(415, { error: 'Esse arquivo não é um PDF.' }, cors);
  }
  let displayName = 'livro.pdf';
  try {
    displayName = decodeURIComponent(request.headers.get('X-File-Name') || '').slice(0, 120) || displayName;
  } catch {}

  const start = await fetch(`${GEMINI_API}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': env.AI_API_KEY,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(bytes.byteLength),
      'X-Goog-Upload-Header-Content-Type': 'application/pdf',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: displayName } }),
  }).catch(() => null);
  const uploadUrl = start?.ok ? start.headers.get('x-goog-upload-url') : null;
  if (!uploadUrl) return reply(502, { error: 'Não foi possível enviar o PDF ao EKS AI.' }, cors);

  const done = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: bytes,
  }).catch(() => null);
  let file = done?.ok ? (await done.json().catch(() => null))?.file : null;
  if (!file?.name) return reply(502, { error: 'Não foi possível enviar o PDF ao EKS AI.' }, cors);

  // PDFs grandes passam um tempinho "processando" antes de poderem ser lidos.
  for (let i = 0; i < 20 && file.state === 'PROCESSING'; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const res = await fetch(`${GEMINI_API}/v1beta/${file.name}`, {
      headers: { 'x-goog-api-key': env.AI_API_KEY },
    }).catch(() => null);
    if (res?.ok) file = (await res.json().catch(() => null)) ?? file;
  }
  if (file.state === 'FAILED') {
    return reply(422, { error: 'O EKS AI não conseguiu ler esse PDF.' }, cors);
  }
  return reply(200, { file: file.name, expiresAt: file.expirationTime ?? null }, cors);
}

async function askPdf(request, env, cors) {
  const input = await readJson(request);
  if (input === undefined) return reply(413, { error: 'Pergunta grande demais.' }, cors);
  const file = typeof input?.file === 'string' ? input.file : '';
  const system = typeof input?.system === 'string' ? input.system.slice(0, MAX_PDF_SYSTEM_CHARS) : '';
  const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : '';
  if (!FILE_NAME.test(file) || !prompt) return reply(400, { error: 'Pedido inválido.' }, cors);
  const history = Array.isArray(input?.history)
    ? input.history
        .filter((m) => m && ['user', 'model'].includes(m.role) && typeof m.text === 'string' && m.text.trim())
        .slice(-MAX_PDF_HISTORY)
    : [];
  // A conversa precisa começar com a pessoa falando (é ali que o livro vai junto).
  while (history.length && history[0].role !== 'user') history.shift();
  const size = system.length + prompt.length + history.reduce((n, m) => n + m.text.length, 0);
  if (size > MAX_PDF_PROMPT_CHARS) {
    return reply(413, { error: 'Pergunta grande demais.' }, cors);
  }

  const body = JSON.stringify({
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    // O livro vai na primeira mensagem da conversa; as seguintes são só texto.
    contents: [...history, { role: 'user', text: prompt }].map((m, i) => ({
      role: m.role,
      parts: [
        ...(i === 0
          ? [{ file_data: { mime_type: 'application/pdf', file_uri: `${GEMINI_API}/v1beta/${file}` } }]
          : []),
        { text: m.text },
      ],
    })),
    generationConfig: { temperature: 0.4, maxOutputTokens: MAX_PDF_OUTPUT_TOKENS },
  });

  let upstream = null;
  let sawQuota = false;
  for (const model of geminiModels(env)) {
    const res = await fetch(`${GEMINI_API}/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': env.AI_API_KEY, 'Content-Type': 'application/json' },
      body,
    }).catch(() => null);
    if (!res) continue;
    upstream = res;
    if (res.status === 429) sawQuota = true;
    // 403/400 aqui quase sempre é o arquivo que já expirou: não adianta trocar de modelo.
    if ([400, 403].includes(res.status)) break;
    if (![404, 429, 500, 503].includes(res.status)) break;
  }

  if (sawQuota && (!upstream || [404, 429, 500, 503].includes(upstream.status))) {
    return reply(429, { error: 'O EKS AI atingiu o limite gratuito por agora. Tente mais tarde.' }, cors);
  }
  if (!upstream) return reply(502, { error: 'O EKS AI está fora do ar agora.' }, cors);
  if (upstream.status === 429) {
    return reply(429, { error: 'O EKS AI atingiu o limite gratuito por agora. Tente mais tarde.' }, cors);
  }
  if (upstream.status === 400 || upstream.status === 403) {
    // Nem todo 400 é livro expirado: o app apaga o livro e a conversa quando recebe "expired".
    const failure = (await upstream.clone().json().catch(() => null))?.error ?? {};
    const message = String(failure.message ?? '');
    if (failure.status === 'FAILED_PRECONDITION') {
      return reply(409, { error: 'O livro ainda está sendo preparado no EKS AI. Tente em instantes.' }, cors);
    }
    if (upstream.status === 403 || /file/i.test(message)) {
      return reply(410, { error: 'O livro expirou no EKS AI. Envie o PDF de novo.', expired: true }, cors);
    }
    return reply(502, { error: 'O EKS AI não aceitou o pedido. Tente uma pergunta mais curta.' }, cors);
  }
  if (!upstream.ok) return reply(502, { error: `O EKS AI respondeu com erro (${upstream.status}).` }, cors);

  const data = await upstream.json().catch(() => null);
  const content = (data?.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('')
    .trim();
  if (!content) return reply(502, { error: 'O EKS AI não conseguiu responder sobre esse livro.' }, cors);
  return reply(200, { content }, cors);
}

async function deletePdf(request, env, cors) {
  const input = await readJson(request);
  const file = typeof input?.file === 'string' ? input.file : '';
  if (!FILE_NAME.test(file)) return reply(400, { error: 'Pedido inválido.' }, cors);
  await fetch(`${GEMINI_API}/v1beta/${file}`, {
    method: 'DELETE',
    headers: { 'x-goog-api-key': env.AI_API_KEY },
  }).catch(() => null);
  return reply(200, { ok: true }, cors);
}

const PDF_ROUTES = {
  '/pdf': uploadPdf,
  '/pdf/ask': askPdf,
  '/pdf/delete': deletePdf,
};
