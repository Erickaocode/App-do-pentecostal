import { INTENT_GUIDANCE, type NoteIntent } from '../ml/intent';
import type { ChatMessage } from './ollama';

/** Tamanho máximo da anotação mandada para a IA. */
export const MAX_NOTE_CHARS = 3000;

export const SUGGEST_SYSTEM_PROMPT = `Você é o EKS AI, assistente do App do Pentecostal, e ajuda pregadores pentecostais a encontrar versículos bíblicos.
Leia a anotação e entenda o SENTIDO (não só as palavras). Indique versículos que realmente combinam com o assunto, a situação e a mensagem do texto.
Use apenas referências que existem, no formato "Livro capítulo:versículo". Não escreva o texto do versículo.
Responda SOMENTE com JSON: {"versiculos":[{"ref":"Livro cap:vers","motivo":"frase curta explicando por que combina"}]}`;

export interface SuggestPromptInput {
  text: string;
  intent?: NoteIntent | null;
  profile?: string;
  themeHints?: string[];
}

/** Mensagens do pedido de versículos para a IA. Função pura: fácil de testar. */
export function buildSuggestMessages({ text, intent, profile, themeHints = [] }: SuggestPromptInput): ChatMessage[] {
  return [
    { role: 'system', content: SUGGEST_SYSTEM_PROMPT },
    {
      role: 'user',
      content: [
        `Anotação:\n${text.slice(0, MAX_NOTE_CHARS)}`,
        intent ? INTENT_GUIDANCE[intent] : '',
        profile ? `Escolha e explique pensando nesta pessoa:\n${profile}` : '',
        themeHints.length > 0
          ? `Temas que parecem estar no texto (confira, não são certeza): ${themeHints.join('; ')}.`
          : '',
        'Indique até 6 versículos.',
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ];
}
