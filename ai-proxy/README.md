# Ponte do EKS AI (Cloudflare Worker)

Servidor intermediário do app: IA na nuvem (Gemini, com o Workers AI como reserva),
livros em PDF e pagamento das assinaturas (PicPay + código de licença).

Todos os comandos abaixo rodam **dentro desta pasta** (`app/ai-proxy`).

## Segredos

Segredos nunca entram no código, no app nem em conversa. Só por:

```bash
npx wrangler@4 secret put NOME_DO_SEGREDO
```

O comando pede o valor no terminal e o guarda na Cloudflare.

| Segredo | Para quê |
|---|---|
| `AI_API_KEY` | Chave do Gemini (Google AI Studio) |
| `PICPAY_CLIENT_ID` | Credencial do "Link de pagamento" do PicPay |
| `PICPAY_CLIENT_SECRET` | Credencial do "Link de pagamento" do PicPay (aparece uma vez só no painel) |
| `PICPAY_WEBHOOK_KEY` | Chave do aviso de pagamento, gerada no painel do PicPay (veja abaixo) |
| `ADMIN_TOKEN` | Senha sua para emitir códigos à mão (`/admin/license`). Invente uma longa |

## Modo manual (o de agora: links fixos, sem a API do PicPay)

O app abre o link fixo de cada plano (em `src/billing/paymentLinks.ts`). Você libera o código à mão.

**Para ligar (uma vez):**

1. `npx wrangler@4 kv namespace create LICENSES` e, em `wrangler.toml`, tire o `#` das 3 linhas de
   `[[kv_namespaces]]` colando o `id` mostrado.
2. `npx wrangler@4 secret put ADMIN_TOKEN` (invente uma senha longa; só você usa).
3. `npx wrangler@4 deploy`.

Confira no painel do PicPay que os 3 links não têm data para expirar.

**Quando cair um pagamento** (o painel mostra o e-mail de quem pagou):

1. Veja se a pessoa já tem código: `-d '{"find":"pessoa@exemplo.com"}'` (comando completo abaixo).
2. Não tem: crie com `-d '{"plan":"pro","email":"pessoa@exemplo.com"}'`.
   Já tem (é renovação): `-d '{"plan":"pro","email":"pessoa@exemplo.com","code":"ABCD-EFGH-JKMN-PQRS"}'`
   soma 30 dias ao mesmo código.
3. Mande o código para esse e-mail. A pessoa digita em Assinaturas → "tenho um código".

Planos: `premium`, `pro`, `vitalicio`.

**Quando tiver as credenciais da API:** siga "Ligar o pagamento automático" abaixo e troque
`PAYMENT_MODE` para `'auto'` em `src/billing/paymentLinks.ts` (vale na próxima versão do app).

## Ligar o pagamento automático (com a API do PicPay)

1. **Criar o banco das licenças:**
   ```bash
   npx wrangler@4 kv namespace create LICENSES
   ```
   Em `wrangler.toml`, tire o `#` das 3 linhas de `[[kv_namespaces]]` e cole o `id` que o comando mostrou.

2. **Guardar os segredos:** `PICPAY_CLIENT_ID`, `PICPAY_CLIENT_SECRET`, `PICPAY_WEBHOOK_KEY` e `ADMIN_TOKEN`, um por vez, com `npx wrangler@4 secret put`.

3. **Publicar:**
   ```bash
   npx wrangler@4 deploy
   ```

Sem o KV ou sem as credenciais, a ponte responde "O pagamento ainda não está disponível."
e o resto (IA, livros) segue funcionando.

## Onde pegar as credenciais do PicPay

Painel do PicPay Empresas → **Integrações** → cartão **Link de pagamento** → **Gerar token**.
O `client_secret` só aparece uma vez: guarde antes de fechar. Para testar sem dinheiro de
verdade, use as **Credenciais Sandbox** da mesma tela e aponte a ponte para o sandbox com as
variáveis `PICPAY_API_BASE` e `PICPAY_TOKEN_URL`.

## Aviso de pagamento (webhook)

No painel do PicPay: **Minha conta / Configurações → Meu Checkout → URL de notificação**, cadastre:

```
https://pentecostal-ia.app-do-pentecostal.workers.dev/pay/webhook
```

O painel gera a chave de autorização desse aviso: é ela que vai em `PICPAY_WEBHOOK_KEY`.
A ponte confere a chave e, mesmo assim, pergunta ao PicPay se o pagamento caiu antes de
liberar o plano. Sem o aviso, o botão "Já paguei" do app também confirma.

## Códigos para convidados (Vitalício)

Antes de ligar `REQUIRE_LICENSE = "true"`, dê um código a cada convidado:

```bash
curl -X POST https://pentecostal-ia.app-do-pentecostal.workers.dev/admin/license \
  -H "Authorization: Bearer SEU_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"plan":"vitalicio","email":"convidado@exemplo.com"}'
```

A resposta traz o `code`; a pessoa digita em Assinaturas → "Recebi um código de convidado"
(na versão pública: "tenho um código").

## Suporte: código perdido, vazado ou devolvido

Mesma rota, mesmo `Authorization: Bearer SEU_ADMIN_TOKEN`:

- **Pessoa perdeu o código:** `-d '{"find":"pessoa@exemplo.com"}'` devolve `{"codes":[...]}`.
  Antes de passar o código, confira que o pedido veio desse mesmo e-mail.
- **Código vazou ou foi compartilhado:** `-d '{"revoke":"ABCD-EFGH-JKMN-PQRS"}'` apaga o código.
- **Devolução ou contestação no PicPay:** automático pelo aviso do PicPay. Mensal perde os
  30 dias daquele pagamento; Vitalício encerra na hora. O código continua existindo, vencido.

## Travas (em `wrangler.toml`, todas nascem `"false"`)

| Trava | Ligue quando |
|---|---|
| `REQUIRE_APP_KEY` | Não houver mais APKs antigos sem o código do app |
| `REQUIRE_TASKS` | Todos usarem a versão que manda a tarefa (`task`) em vez das mensagens prontas |
| `REQUIRE_LICENSE` | Os convidados já tiverem códigos: aí esboço e livros exigem Pro, e a IA na nuvem exige plano pago |

## Trocar de IA

`AI_PROVIDERS = "gemini,workers-ai"` é a ordem. Para o Workers AI virar o principal
(sem depender do Gemini): `AI_PROVIDERS = "workers-ai,gemini"`, ou só `"workers-ai"`.
Os livros em PDF ainda usam o Gemini.

## Testes

Na pasta `app`: `npm test`. Conferir o pacote sem publicar: `npx wrangler@4 deploy --dry-run`.
