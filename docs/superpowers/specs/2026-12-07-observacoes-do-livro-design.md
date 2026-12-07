# Observações do livro no esboço — design curto

**Por quê:** quem monta um esboço muitas vezes não conhece o livro em PDF que enviou, nem o que ele traz. O livro deve aprofundar o esboço bíblico, sem ser obrigatório.

**Metas**
- No painel Esboço, depois de gerar, um botão opcional "Trazer observações do livro" (só aparece com livro enviado e IA na nuvem).
- Ao tocar: quadro "Sobre este livro" (2–3 frases) + uma observação por ponto, com a página.
- Se o livro não trata do tema, avisa claramente e não inventa.
- As observações entram ao inserir o esboço na anotação.
- Na aba Livros, o esboço feito a partir do livro começa com "## Sobre o livro".

**Não metas:** mudar como o esboço bíblico é gerado; o livro moldar os pontos; nova cota.

**Abordagens consideradas**
- A) Um pedido só, livro dentro da geração do esboço — descartada: o livro passaria a moldar o esboço.
- B) Dois passos, observações sob demanda — **escolhida** pelo usuário: livro opcional, esboço rápido, funciona com livro expirado.

**Decisões do usuário:** B; observações opcionais; resumo do livro para quem não o conhece; esboço da aba Livros começa com resumo.

**Escolhas do builder**
- Lógica pura (prompt + leitura da resposta em JSON) em `src/ai/bookInsights.ts`, testada em `tests/app-logic.test.mjs`.
- Chamada pela rota existente `/pdf/ask` (sem mudança no Worker); livro expirado mostra o mesmo aviso da aba Livros.
- Gerar outro esboço apaga as observações anteriores.
- Esboço já é Pro, então não há trava nova.
