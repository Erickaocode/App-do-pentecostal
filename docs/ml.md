# Aprendizado de máquina do App do Pentecostal

Tudo roda **no aparelho**, em TypeScript puro, sem internet e sem bibliotecas extras.
O código fica em `src/ml/`.

## Peças

| Arquivo | O que faz |
| --- | --- |
| `tokenize.ts` | Texto → atributos: radicais, prefixos (`discu~`), pares de palavras (`perdi_empre`) e sinônimos bíblicos (de `suggest/vocabulary.ts`). |
| `naiveBayes.ts` | Classificador Naive Bayes multinomial (suavização α = 0,1), que aprende aos poucos e é salvo/lido com validação. |
| `examples.ts` | Frases de exemplo de cada um dos 50 temas, do jeito que as pessoas escrevem. |
| `themeModel.ts` | Treina o modelo de temas (nomes, gatilhos, exemplos e texto dos versículos-chave) e o ajusta para cada pessoa (`personalize`). |
| `intent.ts` | Segundo modelo: o tipo da anotação (pregação, devocional, oração, estudo, louvor, testemunho). |
| `feedback.ts` | Registro do que a pessoa viu e inseriu. A nota de cada versículo e tema é a média de uma Beta (palpite inicial de 1 em 10). |
| `rank.ts` | Reordena versículos e grupos de tema pelo gosto da pessoa. |
| `similar.ts` | TF-IDF + cosseno para "Você já escreveu sobre isso". |
| `insights.ts` | "Seus assuntos": o tema principal de cada anotação, contado. |
| `brain.ts` | Liga tudo ao banco: modelo em cache, registro salvo em `settings` (`mlFeedback`), botão de apagar. |

## Fluxo das sugestões

1. `suggestVerses` acha temas pelos gatilhos e, com o modelo, **pelo sentido** (grupos marcados "Pelo sentido do seu texto").
2. `rankGroups` e `rankThemeGroups` reordenam pelo histórico da pessoa.
3. Com a IA na nuvem, os temas encontrados e o tipo da anotação vão como dica no pedido (`ai/suggestPrompt.ts`).
4. Inserir um versículo chama `notePicked`: o texto vira exemplo (só os atributos) e o modelo pessoal muda.

## Mais de uma versão da Bíblia

Os assuntos são sempre procurados na versão padrão (`themeDb`, a Bíblia Livre), mesmo com outra na
tela; só o texto mostrado e a busca por palavras usam a versão escolhida. Medido em 31/dez/2026,
comparando Bíblia Livre e ONBV: antes, os temas do modelo mudavam em 49 de 252 frases e os das
citações em 168 de 272; agora, em nenhuma. O teste é `tests/ai-versions.test.mjs`.

## Privacidade

- O registro guarda temas, chaves de versículos e atributos (palavras soltas), **nunca o texto inteiro**.
- Limites: 500 versículos e 200 exemplos.
- "Apagar o que o app aprendeu", no painel do EKS AI, zera tudo.

## Medir a qualidade

```bash
npm run eval:ml
```

Validação cruzada "deixa um de fora" com as frases de exemplo. Em 18/dez/2026: 39% no 1º palpite e
56% entre os 3 primeiros (o acaso daria 2% e 6%). Em 22/dez/2026, com peso 6 nos gatilhos dos
temas: 48% e 60%. Os testes `generaliza` em `tests/ml.test.mjs` falham se o 1º palpite cair
abaixo de 45% ou o top 3 abaixo de 58%.

Tipo da anotação: 41,5% em 18/dez/2026; em 22/dez/2026, com palavras-gatilho por tipo
(`INTENT_TRIGGERS` em `intent.ts`), 76% (cerca de 66% sem contar as palavras que também aparecem
nas frases de exemplo, que é a estimativa mais honesta). O teste falha abaixo de 70%.

Para melhorar: mais frases em `examples.ts` (o que mais ajuda), mais sinônimos em
`vocabulary.ts` (o teste confere se cada palavra existe na Bíblia do app) e rodar a avaliação.
