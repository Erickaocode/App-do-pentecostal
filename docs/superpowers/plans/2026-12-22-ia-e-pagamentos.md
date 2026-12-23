# IA independente do Gemini e pagamento das assinaturas — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Workers AI como reserva do Gemini, instruções da IA montadas na ponte, aprendizado no aparelho mais preciso e cobrança (Pix/cartão pelo PicPay) com código de licença conferido pela ponte.

**Architecture:** A ponte (`ai-proxy/`, Cloudflare Worker) ganha módulos pequenos: `providers.js` (Gemini e Workers AI), `tasks.js` (monta as mensagens a partir dos construtores puros de `src/ai/`), `license.js` (códigos no KV `LICENSES`), `payments/picpay.js` (Link de pagamento do PicPay) e `billing.js` (rotas `/pay/*`, `/license`, `/admin/license`). O app ganha `src/billing/` e a aba Assinaturas passa a vender de verdade. Toda trava nova nasce desligada (`REQUIRE_TASKS`, `REQUIRE_LICENSE` = `"false"`).

**Tech Stack:** Cloudflare Workers (módulos ES, KV, binding `AI`), Expo 57 / React Native 0.86, testes com `node --test` (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-22-seguranca-ia-pagamentos-design.md`

## Global Constraints

- Preços em centavos: Premium 1990 (mensal), Pro 4990 (mensal), Vitalício 49700 (único).
- Mensal = 30 dias; renovar antes de vencer soma 30 dias ao vencimento; Vitalício não vence (`expiresAt: null`).
- Código de licença: 16 caracteres do alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, em grupos de 4 com `-`.
- Segredos só por `wrangler secret put`: `PICPAY_CLIENT_ID`, `PICPAY_CLIENT_SECRET`, `PICPAY_WEBHOOK_KEY`, `ADMIN_TOKEN`. Nunca no código, no app ou no chat.
- Sem credenciais do PicPay, `/pay/start` responde 503 "O pagamento ainda não está disponível."
- Nada de deploy pelo agente; o usuário roda `npx wrangler@4 deploy`.
- Commits: uma mudança por commit, mensagem curta em português, sem "e", sem coautoria; push no master após cada um.
- Texto para a pessoa em português simples e acolhedor.

## Review Focus

- Aviso do PicPay repetido ou fora de ordem: a licença é criada uma vez só (Task 6, teste "aviso repetido não cria outra licença").
- Pessoa que fecha o app antes de o pagamento cair: ao voltar, "Já paguei" ainda acha o código pelo `chargeId` salvo (Task 8, teste do status pendente → pago).
- Sem internet ao abrir o app: o plano conferido por último vale até o vencimento (Task 9, teste de `effectivePlan`).
- Código digitado com minúsculas, espaços ou sem traços: é aceito (Task 5, teste de `normalizeCode`).
- Workers AI devolvendo `{response}` ou `{choices}` (modelos diferentes): os dois formatos funcionam (Task 1).

---

### Task 1: Workers AI como reserva na ponte

**Files:**
- Create: `ai-proxy/providers.js`
- Modify: `ai-proxy/worker.js` (laço de modelos do `/chat`), `ai-proxy/wrangler.toml`
- Test: `tests/worker.test.mjs`

**Interfaces:**
- Produces: `workersAiChat(env, messages, { json, temperature, maxTokens }) -> Promise<{ ok: true, content: string } | { ok: false, quota: boolean }>`; `providerOrder(env) -> ('gemini' | 'workers-ai')[]` lido de `AI_PROVIDERS` (padrão `"gemini,workers-ai"`; sem binding `env.AI`, o Workers AI sai da lista).

- [ ] Testes: (a) Gemini 429 em todos os modelos + `env.AI.run` respondendo `{response:'Hebreus 11:1'}` → 200 com esse texto; (b) `env.AI.run` devolvendo `{choices:[{message:{content:'x'}}]}` → 200 `x`; (c) Gemini 429 e `env.AI.run` lançando erro → 429 com a mensagem de limite; (d) `AI_PROVIDERS="workers-ai,gemini"` → o Gemini não é chamado quando o Workers AI responde; (e) sem `env.AI` o comportamento atual não muda.
- [ ] Rodar e ver falhar.
- [ ] Implementar. `json` vira `response_format: { type: 'json_object' }`; se o `run` lançar com JSON, tenta uma vez sem `response_format`. `max_tokens` = 4000.
- [ ] `wrangler.toml`: `[ai] binding = "AI"`, `AI_PROVIDERS = "gemini,workers-ai"`, `WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast"`.
- [ ] `npm test` verde; commits separados: módulo + testes, ligação no `/chat`, configuração.

### Task 2: Instruções montadas na ponte (`task`)

**Files:**
- Create: `src/ai/outlinePrompt.ts` (puro: `OUTLINE_SYSTEM_PROMPT`, `buildOutlineMessages(req: OutlinePromptInput): ChatMessage[]`, com `hints: string[]` já em texto "Livro cap:vers"), `ai-proxy/tasks.js`
- Modify: `src/ai/outline.ts` (passa a usar `buildOutlineMessages`), `src/ai/engine.ts`, `src/ai/aiSuggest.ts`, `ai-proxy/worker.js`
- Test: `tests/ai.test.mjs`, `tests/worker.test.mjs`

**Interfaces:**
- Consumes: `buildSuggestMessages` (`src/ai/suggestPrompt.ts`).
- Produces: corpo novo do `/chat`: `{ task: 'suggest' | 'outline', input, json?, temperature? }`; `buildTaskMessages(task, input) -> ChatMessage[] | null` em `ai-proxy/tasks.js` (null = tarefa ou entrada inválida → 400). `aiChat(engine, messages, { task?: { name, input } })`: na nuvem manda o `task`; no Ollama usa `messages`.

- [ ] Teste: `buildOutlineMessages` produz o mesmo texto que o `outline.ts` produzia (system idêntico; user contém título, texto base, dicas).
- [ ] Testes da ponte: `{task:'suggest', input:{text:'fé'}}` → o Gemini recebe o system do app; `{task:'outro'}` → 400; `input.text` acima de 3000 caracteres é cortado (via `fenceNote`); com `REQUIRE_TASKS="true"`, `{messages}` → 400 "Atualize o App do Pentecostal"; com `"false"`, `{messages}` continua aceito.
- [ ] Implementar; `ai-proxy/tasks.js` importa `../src/ai/suggestPrompt.ts` e `../src/ai/outlinePrompt.ts` (o wrangler empacota o TypeScript).
- [ ] App: `aiSuggest.ts` e `outline.ts` passam `task`.
- [ ] Conferir que o pacote sai: `npx wrangler@4 deploy --dry-run --outdir <scratchpad>/bundle` em `ai-proxy/`.
- [ ] `wrangler.toml`: `REQUIRE_TASKS = "false"`. Commits separados.

### Task 3: Aprendizado mais preciso

**Files:** `src/ml/examples.ts`, `src/ml/naiveBayes.ts`, `src/ml/tokenize.ts`, `src/ml/intent.ts` (o que a medição justificar)

- [ ] Medir a linha de base com `npm run eval:ml` (39% 1º tema, 56% top-3, 41,5% tipo).
- [ ] Testar uma ideia por vez (ex.: mais exemplos dos temas que mais erram, pares de palavras, peso do versículo x exemplo). Fica só a que sobe uma nota sem baixar outra; cada uma num commit, com a nota nova registrada em `docs/ml.md`.
- [ ] `npm test` verde.

### Task 4: Licenças no KV

**Files:**
- Create: `ai-proxy/license.js`
- Test: `tests/license.test.mjs`

**Interfaces:**
- Produces: `PLAN_PRICES = { premium: 1990, pro: 4990, vitalicio: 49700 }`; `newLicenseCode(random = crypto.getRandomValues) -> string`; `normalizeCode(text) -> string | null`; `grantLicense(kv, { plan, email, code?, now }) -> Promise<{ code, plan, expiresAt: string | null }>`; `readLicense(kv, code, now) -> Promise<{ plan, expiresAt } | null>` (vencida → null); `planAllows(plan, need: 'premium' | 'pro') -> boolean`. KV: `lic:<código>` → JSON `{ plan, email, expiresAt, createdAt }`.

- [ ] Testes com um KV de mentira (`Map` com `get`/`put`): formato do código; `normalizeCode(' abcd efgh-jkmn pqrs ')` → `ABCD-EFGH-JKMN-PQRS`, com letra fora do alfabeto → null; mensal vence em 30 dias; renovar antes do vencimento soma 30 dias ao vencimento; renovar depois de vencido conta de agora; Vitalício `expiresAt: null` e renovar um mensal para Vitalício vira null; `readLicense` de vencida → null; `planAllows('premium','pro')` → false.
- [ ] Ver falhar, implementar, ver passar, commit.

### Task 5: Adaptador do PicPay (Link de pagamento)

**Files:**
- Create: `ai-proxy/payments/picpay.js`
- Test: `tests/picpay.test.mjs`

**Interfaces:**
- Produces: `createCharge(env, { plan, amountCents, orderNumber, redirectUrl }) -> Promise<{ id, checkoutUrl }>` (id = último pedaço do `link`); `chargeStatus(env, id) -> Promise<'paid' | 'pending' | 'refunded'>`; `closeCharge(env, id) -> Promise<void>`; `isConfigured(env) -> boolean`. Base: `env.PICPAY_API_BASE` (padrão `https://ecommerce-api.svc.picpay.com/v1`), token em `env.PICPAY_TOKEN_URL` (padrão `https://ecommerce-api.svc.picpay.com/oauth2/token`).

- [ ] Testes com `fetch` simulado: o token é pedido com `grant_type: client_credentials` e reaproveitado por 4 minutos; `POST /paymentlink/create` recebe `amounts.product` em centavos, `methods: ['BRCODE','CREDIT_CARD']`, `brcode_arrangements: ['PICPAY','PIX']`, `card_max_installment_number: 1`, `order_number` ≤ 15 caracteres; status: transação `PAYED` → `paid`, `REFUNDED`/`PARTREFUNDED` (sem outra paga) → `refunded`, nenhuma → `pending`; erro do PicPay vira exceção com mensagem em português.
- [ ] Ver falhar, implementar, ver passar, commit.

### Task 6: Rotas de pagamento e licença

**Files:**
- Create: `ai-proxy/billing.js`
- Modify: `ai-proxy/worker.js` (roteia `/pay/start`, `/pay/status`, `/pay/webhook`, `/license`, `/admin/license`), `ai-proxy/wrangler.toml` (`[[kv_namespaces]] binding = "LICENSES"`, id a preencher pelo usuário)
- Test: `tests/billing.test.mjs`

**Interfaces:**
- Consumes: Tasks 4 e 5.
- Produces (JSON): `POST /pay/start {plan, email, code?}` → `{chargeId, checkoutUrl, claim}`; `POST /pay/status {chargeId, claim}` → `{status:'pending'}` ou `{status:'paid', code, plan, expiresAt}`; `POST /pay/webhook` (cabeçalho `authorization` = `PICPAY_WEBHOOK_KEY`) → 200; `POST /license {code}` → `{plan, expiresAt}` ou 404; `POST /admin/license` (`Authorization: Bearer ADMIN_TOKEN`) `{plan, email}` → `{code}`. KV: `charge:<id>` → `{plan, email, renew, claimHash, code?, status}`.

- [ ] Testes: e-mail inválido ou plano `base` → 400; sem credenciais → 503; `claim` errado → 403; status consulta o PicPay quando ainda pendente e emite a licença na hora; webhook com chave errada → 401; webhook não confia no corpo (status vem de `chargeStatus`); aviso repetido não cria outra licença; `code` em `/pay/start` renova a mesma licença; `/admin/license` sem token ou com token errado → 401; rotas de pagamento passam pelo limite por aparelho.
- [ ] Ver falhar, implementar, ver passar, commits separados (módulo, rotas no worker, configuração).

### Task 7: Recursos pagos conferidos na ponte

**Files:** Modify `ai-proxy/worker.js`, `ai-proxy/wrangler.toml` (`REQUIRE_LICENSE = "false"`); Test `tests/worker.test.mjs`

**Interfaces:** cabeçalho `X-License` (e `Access-Control-Allow-Headers` passa a incluí-lo). Com `REQUIRE_LICENSE="true"`: `/chat` com `task:'outline'` e `/pdf*` exigem Pro/Vitalício; outros `/chat` exigem Premium ou acima; sem licença válida → 402 `{error:'Recurso do plano Pro. Assine na aba Assinaturas.'}`.

- [ ] Testes: flag desligada → nada muda; ligada sem cabeçalho → 402; Premium no esboço → 402; Pro no esboço → 200; vencida → 402. Ver falhar, implementar, passar, commit.

### Task 8: Cliente de cobrança no app

**Files:** Create `src/billing/client.ts`; Test `tests/billing-client.test.mjs`

**Interfaces:**
- Consumes: `cloudUrl` (`src/ai/engine.ts`).
- Produces: `startPayment(plan, email, code?) -> Promise<{ chargeId, checkoutUrl, claim }>`; `paymentStatus(chargeId, claim) -> Promise<{ status: 'pending' } | { status: 'paid'; license: StoredLicense }>`; `checkLicense(code) -> Promise<StoredLicense | null>` (null = código não existe; erro de rede lança `BillingError`); `type StoredLicense = { code; plan: PlanId; expiresAt: string | null; checkedAt: string }`.

- [ ] Testes com `fetch` simulado: erros da ponte viram `BillingError` com a mensagem dela; 404 do `/license` → null; pendente → pago.
- [ ] Ver falhar, implementar, passar, commit.

### Task 9: Plano vindo da licença

**Files:** Create `src/billing/license.ts`; Modify `src/context/PlanContext.tsx`, `src/ai/engine.ts`, `src/ai/books.ts` (mandam `X-License`); Test `tests/billing-client.test.mjs`

**Interfaces:**
- Produces: `effectivePlan(license: StoredLicense | null, now: Date) -> PlanId` (sem licença ou vencida → `base`); chaves de configuração `license` (JSON de `StoredLicense`) e `pendingPayment` (`{chargeId, claim, plan}`); `PlanContext` expõe `{ plan, license, activate(code), refresh(), setPlan }` (`setPlan` só no modo de teste); `licenseHeader(): Record<string,string>` lido de um cache em memória que o `PlanContext` mantém.

- [ ] Testes de `effectivePlan`: vencido → base; Vitalício sem vencimento → vitalicio; sem internet usa o último conferido até o vencimento.
- [ ] `PlanContext`: ao abrir, lê a licença salva e confere na ponte (falha de rede mantém a salva); a edição Vitalício continua igual. Corrige junto a corrida do carregamento inicial (escolha feita antes de o banco responder não é sobrescrita).
- [ ] `tsc` limpo, `npm test` verde, commits separados.

### Task 10: Aba Assinaturas vende

**Files:** Modify `src/screens/PlansScreen.tsx`; Create `web/pago/index.html` (volta do pagamento: "Pagamento recebido. Volte ao App do Pentecostal e toque em Já paguei.")

- [ ] "Assinar" pede o e-mail (campo na própria tela), chama `startPayment`, salva `pendingPayment` e abre `checkoutUrl` com `Linking.openURL`. `redirectUrl` = `https://erickaocode.github.io/App-do-pentecostal/web/pago/`.
- [ ] Com pagamento pendente: cartão "Já paguei" (chama `paymentStatus`; pago → `activate` e mostra o código para a pessoa guardar).
- [ ] "Tenho um código" ativa em outro aparelho.
- [ ] Mensal a 5 dias ou menos de vencer: "Renovar" (manda o `code` atual).
- [ ] Sem credenciais (503): mensagem "O pagamento ainda não está disponível. Tente em breve." e os botões continuam.
- [ ] `tsc` limpo; abrir no navegador (`npx expo start --web`) e conferir a tela; commits separados.

### Task 11: Privacidade e documentação

- [ ] `web/privacidade`: e-mail e código da licença guardados na Cloudflare só para a assinatura; pagamento feito no PicPay (o app não vê dados do cartão); Workers AI (Cloudflare) como reserva da IA.
- [ ] `ai-proxy/README` ou comentário no `wrangler.toml`: os 3 comandos do usuário (KV, segredos, deploy) e onde cadastrar o aviso no painel do PicPay (`https://pentecostal-ia.app-do-pentecostal.workers.dev/pay/webhook`).
- [ ] Commits separados.
