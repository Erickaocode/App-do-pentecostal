/**
 * Tarefas da IA: o app diz O QUE quer (sugerir versículos, montar esboço) e a ponte monta o
 * pedido com os mesmos construtores do app. Assim ninguém usa a ponte como uma IA genérica
 * mandando instruções próprias, e trocar de provedor permite ajustar o pedido aqui.
 */
import { buildOutlineMessages } from '../src/ai/outlinePrompt.ts';
import { buildSuggestMessages } from '../src/ai/suggestPrompt.ts';

const INTENTS = ['sermao', 'devocional', 'oracao', 'estudo', 'louvor', 'testemunho'];

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
const list = (value, count, max) =>
  Array.isArray(value)
    ? value.filter((v) => typeof v === 'string' && v.trim()).slice(0, count).map((v) => v.slice(0, max))
    : [];

/** Mensagens da tarefa; null quando a tarefa não existe ou faltou o essencial. */
export function buildTaskMessages(task, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  if (task === 'suggest') {
    const note = text(input.text, 3000);
    if (!note.trim()) return null;
    return buildSuggestMessages({
      text: note,
      intent: INTENTS.includes(input.intent) ? input.intent : null,
      profile: text(input.profile, 2000),
      themeHints: list(input.themeHints, 8, 80),
    });
  }
  if (task === 'outline') {
    const title = text(input.title, 200);
    if (!title.trim()) return null;
    return buildOutlineMessages({
      title,
      baseText: text(input.baseText, 80),
      notes: text(input.notes, 1500),
      style: text(input.style, 2400),
      profile: text(input.profile, 2000),
      hints: list(input.hints, 8, 60),
      bible: text(input.bible, 60),
      baseVerse: text(input.baseVerse, 700),
    });
  }
  return null;
}
