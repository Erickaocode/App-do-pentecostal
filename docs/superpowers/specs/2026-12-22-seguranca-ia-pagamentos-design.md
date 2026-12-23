# Segurança, IA independente do Gemini, bugs e pagamento das assinaturas — design

Data: 2026-12-22

## Por quê

O app vai começar a cobrar (Premium, Pro e Vitalício). Hoje o plano fica salvo só no aparelho e a
ponte da IA não sabe qual é o plano de quem pede: qualquer pessoa com o endereço da ponte usa o
esboço e os livros em PDF, que são recursos Pro, gastando a cota do Gemini. Ao mesmo tempo, o
usuário quer poder sair do Gemini no futuro sem reescrever o app.

## Objetivos

1. **Segurança**: revisar app, ponte, desktop e site; corrigir o que for real, com testes.
2. **IA**: (a) ponte com provedores trocáveis e Workers AI (Cloudflare) como reserva do Gemini;
   (b) instruções da IA montadas na ponte, não mais no app; (c) melhorar a precisão do
   aprendizado no aparelho (hoje 39% de acerto no 1º tema e 41,5% no tipo da anotação).
3. **Bugs**: caçar, provar com teste e corrigir.
4. **Pagamento**: Pix e cartão pelo PicPay Empresas, com código de licença conferido pela ponte.

## Fora do escopo

- Cobrança dentro da Play Store / App Store (as lojas exigem billing próprio; fica para depois).
- Renovação automática no cartão (não confirmada no PicPay): o mensal é renovado à mão.
- Login com senha. A pessoa é identificada pelo e-mail + código de licença.
- Tirar o Gemini dos livros em PDF: o Workers AI não lê PDF; isso continua no Gemini por ora.

## Abordagens consideradas

**Pagamento**
- *Cobrança na ponte + código de licença (escolhida)*: a ponte cria a cobrança, confirma o
  pagamento consultando o PicPay e gera o código. O app guarda o código e a ponte o confere
  nos recursos pagos. Funciona igual no APK, desktop e iPhone, sem login.
- *Plano só no aparelho, liberado após o pagamento*: simples, mas qualquer um libera o Pro
  mexendo no app, e a ponte continua aberta. Descartada.
- *Conta com login (Firebase/Supabase)*: mais peças, dados pessoais a mais (LGPD). Excesso agora.

**Provedor da IA**
- *Workers AI como reserva, ordem configurável (escolhida pelo usuário)*: mesma conta Cloudflare,
  sem chave nova, cota grátis diária. Trocar a ordem no `wrangler.toml` faz dele o principal.
- OpenRouter e "só deixar trocável" foram descartados pelo usuário.

## Como funciona

### Licença e pagamento (ponte)

- Guardado no **KV `LICENSES`** da Cloudflare: `lic:<código>` → `{plan, email, expiresAt}` e
  `charge:<id>` → `{plan, email, status, code, claimHash}`.
- `POST /pay/start {plan, email, code?}` → cria a cobrança no PicPay e devolve
  `{chargeId, checkoutUrl, claim}`. `claim` é um segredo aleatório só daquele aparelho;
  com `code`, o pagamento renova a licença existente.
- `POST /pay/webhook` → aviso do PicPay. A ponte **não confia no corpo**: só usa o id para
  consultar o status no PicPay. Pago → gera/renova a licença.
- `POST /pay/status {chargeId, claim}` → `{status, code?}`. O app pergunta isso quando a pessoa
  volta do pagamento (o aviso pode atrasar, então o status também consulta o PicPay).
- `POST /license {code}` → `{plan, expiresAt}` ou 404.
- `POST /admin/license` (Bearer `ADMIN_TOKEN`) → gera códigos Vitalício para os convidados,
  que hoje usam a edição Vitalício sem código.
- Mensal = 30 dias a partir do pagamento (renovar soma 30 dias ao vencimento, se ainda não venceu).
  Vitalício não vence.
- Código: 16 letras/números sem ambíguos, em grupos (`ABCD-EFGH-JKLM-NPQR`).
- O PicPay fica num módulo próprio (`ai-proxy/payments/picpay.js`) com duas funções
  (`createCharge`, `getStatus`); um provedor simulado é usado nos testes. Trocar de gateway
  (ex.: Mercado Pago) é escrever outro módulo com as mesmas duas funções.
- Segredos só por `wrangler secret put`: `PICPAY_CLIENT_ID`, `PICPAY_CLIENT_SECRET`, `ADMIN_TOKEN`.
  Sem eles, `/pay/start` responde "pagamento ainda não disponível".

### Recursos pagos conferidos na ponte

- O app manda o código no cabeçalho `X-License`. Esboço e livros em PDF exigem Pro/Vitalício;
  sugestões na nuvem exigem Premium ou acima.
- Liga com `REQUIRE_LICENSE = "true"`. Fica `"false"` até os convidados receberem códigos e os
  APKs antigos saírem de uso (mesma transição do `REQUIRE_APP_KEY`).

### App

- `src/billing/`: cliente da ponte (iniciar pagamento, status, conferir código) e o código salvo.
- `PlanContext`: o plano vem da licença. Confere na ponte ao abrir (com internet); sem internet,
  vale o último plano conferido até o vencimento. A edição Vitalício continua como está.
- Aba Assinaturas: "Assinar" pede o e-mail, abre o pagamento do PicPay, e o botão
  "Já paguei" busca o código. "Tenho um código" ativa em outro aparelho. Perto de vencer (5 dias),
  aparece "Renovar".
- Privacidade (`web/privacidade`): e-mail e código guardados na Cloudflare só para a licença.

### IA

- Ponte: lista de provedores em ordem (`AI_PROVIDERS = "gemini,workers-ai"`). Se o Gemini
  estourar a cota ou cair, o Workers AI (`env.AI.run`, modelo em `WORKERS_AI_MODEL`) responde.
- Instruções no servidor: `/chat` aceita `{task: "suggest" | "outline", input}` e a ponte monta as
  mensagens com os mesmos construtores puros do app (`src/ai/prompts/`), importados pela ponte.
  O formato antigo `{messages}` continua aceito até `REQUIRE_TASKS = "true"`. O Ollama segue
  usando os mesmos construtores no aparelho.
- Aprendizado no aparelho: mais exemplos e melhorias no modelo, medidos com `npm run eval:ml`
  (só fica a mudança que melhora a nota sem piorar a outra).

## O que o usuário precisa fazer (o agente não faz deploy)

1. `npx wrangler kv namespace create LICENSES` e colar o id no `wrangler.toml`.
2. `npx wrangler secret put ADMIN_TOKEN` (e, quando tiver, as duas do PicPay).
3. `npx wrangler@4 deploy` em `ai-proxy/`.

## Decisões deixadas para quem implementa

Nomes internos, mensagens de erro, layout fino da tela de assinar e o modelo exato do Workers AI
(o melhor em português disponível na conta).
