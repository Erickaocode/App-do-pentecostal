# Observações do livro no esboço — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Botão opcional no Esboço que traz um resumo do livro em PDF e uma observação por ponto; esboço da aba Livros começa com "Sobre o livro".

**Architecture:** Lógica pura (prompt e leitura do JSON) em `src/ai/bookInsights.ts`, testável no Node. A chamada reaproveita a rota `/pdf/ask` via um `postAsk` extraído de `askBook` em `src/ai/books.ts`. A tela fica em `SermonOutlinePanel`, e `outlineToHtml` ganha um parâmetro opcional.

**Tech Stack:** Expo 57 / React Native, TypeScript, testes `node:test` (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-07-observacoes-do-livro-design.md`

## Global Constraints
- Textos em português do Brasil; sem mudança no Worker; o esboço bíblico não muda.
- Só aparece com livro salvo (`loadSavedBook`) e `engine?.kind === 'cloud'`.
- Versículos nunca vêm da IA (as observações são só texto).

## Review Focus
- Resposta da IA fora do JSON / com menos observações que pontos → não quebra; pontos sem observação ficam sem quadro (teste em Task 1).
- Livro não trata do tema (`trata_do_tema: false`) → mostra aviso, não mostra quadros (teste em Task 1).
- Livro expirou → apaga o livro salvo, esconde o botão e avisa (Task 2).
- Gerar outro esboço enquanto as observações carregam → resposta antiga é descartada (Task 2, contador `request`).
- Inserir na anotação escapa o HTML das observações (teste em Task 1).

---

### Task 1: Lógica das observações

**Files:** Create `src/ai/bookInsights.ts`; Modify `src/ai/outline.ts` (`outlineToHtml`); Test `tests/app-logic.test.mjs`

**Interfaces — Produces:**
- `interface BookInsights { about: string; covered: boolean; points: string[] }` (`points[i]` é a observação do ponto i, `''` se não houver)
- `insightsPrompt(topic: string, points: { title: string; explanation: string }[]): string` — pede JSON `{ "sobre_o_livro", "trata_do_tema", "observacoes": [{ "ponto", "observacao" }] }`, observação com página "(p. N)".
- `parseInsights(text: string, pointCount: number): BookInsights | null` — `null` se não houver JSON nem `sobre_o_livro`; `observacoes` alinhadas por `ponto` (1-based) ou pela ordem; `covered` = `trata_do_tema !== false`.
- `outlineToHtml(outline, insights?: BookInsights | null)` — com insights: `<h2>Sobre o livro</h2>` antes da Introdução e `<blockquote><b>Do livro:</b> …</blockquote>` após os versículos de cada ponto (só se `covered`).

- [ ] Testes em `describe('observações do livro')`: JSON limpo → 3 pontos; JSON cercado de texto → lido; `ponto` fora de ordem → alinhado; menos observações → `''`; `trata_do_tema: false` → `covered === false`; lixo → `null`; `outlineToHtml` com `<script>` na observação sai escapado. (`outline.ts` importa módulos de banco: testar o HTML via função pura `insightsHtmlParts` exportada de `bookInsights.ts`, usada por `outlineToHtml`.)
- [ ] `npm test` → falha. Implementar. `npm test` → passa. Commit "Lógica das observações do livro".

### Task 2: Botão no Esboço + resumo no esboço da aba Livros

**Files:** Modify `src/ai/books.ts`, `src/components/SermonOutlinePanel.tsx`

**Interfaces — Consumes:** Task 1. **Produces:** `askBookInsights(book: BookFile, topic: string, points: OutlinePoint[], profile?: string): Promise<BookInsights>` (lança `AiError` se não ler; `BookExpiredError` se expirou).

- [ ] Extrair `postAsk(book, system, prompt, history)` de `askBook`; `askBookInsights` usa `SYSTEM_PROMPT` + `insightsPrompt`.
- [ ] Prompt `outline` da aba Livros começa com "## Sobre o livro — 2 a 3 frases: o que o livro é e o que o autor ensina".
- [ ] Painel: carrega o livro com `useUserDb` + `loadSavedBook`; botão "Trazer observações do livro" (mostra o título) abaixo do esboço; carregando "O EKS AI está lendo o livro..."; quadro "Sobre este livro"; aviso "Este livro não trata desse tema." quando `!covered`; quadros "Do livro" por ponto; gerar outro esboço limpa; inserir passa `insights`.
- [ ] `npx tsc --noEmit` e `npm test` passam. Commit "Observações do livro no esboço" e "Esboço do livro começa com resumo".
