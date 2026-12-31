import type { ChatMessage } from './ollama';

/** O que o app quer da IA; a ponte monta o pedido com os mesmos construtores do app. */
export type AiTask =
  | { name: 'suggest'; input: { text: string; intent?: string | null; profile?: string; themeHints?: string[] } }
  | {
      name: 'outline';
      input: { title: string; baseText?: string; notes?: string; style?: string; profile?: string; hints?: string[]; bible?: string; baseVerse?: string };
    };

/** Corpo do POST /chat: com tarefa, só a tarefa (formato novo); sem, as mensagens prontas. */
export function cloudChatBody(
  messages: ChatMessage[],
  options: { json?: boolean; temperature?: number; task?: AiTask }
): Record<string, unknown> {
  const { json = false, temperature, task } = options;
  return task
    ? { task: task.name, input: task.input, json, temperature }
    : { messages, json, temperature };
}
