import type { SQLiteDatabase } from 'expo-sqlite';
import { detectIntent } from '../ml/intent';
import type { SuggestionItem } from '../suggest/suggestVerses';
import { aiChat, type AiEngine } from './engine';
import { asList, asText, parseJsonLoose } from './ollama';
import { resolveReferences } from './outline';
import { buildSuggestMessages, MAX_NOTE_CHARS } from './suggestPrompt';

interface AiAnswer {
  versiculos?: unknown;
}

/** Versículos escolhidos pela IA para a anotação, conferidos na Bíblia do app. */
export async function aiSuggestVerses(
  db: SQLiteDatabase,
  engine: AiEngine,
  text: string,
  skip: Set<string>,
  /** Perfil do quiz: para o recém-convertido, versículos das bases da fé (opcional). */
  profile = '',
  /** Avisa quem respondeu: a nuvem ou o Ollama (opcional). */
  onAnswered?: (via: 'cloud' | 'ollama') => void,
  /** Temas que o aprendizado de máquina do aparelho viu no texto (dica, opcional). */
  themeHints: string[] = []
): Promise<SuggestionItem[]> {
  // O aparelho reconhece o tipo da anotação (pregação, oração...) e a IA ajusta a escolha.
  const intent = detectIntent(text);
  const answer = await aiChat(
    engine,
    buildSuggestMessages({ text, intent, profile, themeHints }),
    {
      json: true,
      temperature: 0.4,
      onAnswered,
      cache: true,
      // Só o começo vai: a ponte usa no máximo MAX_NOTE_CHARS.
      task: { name: 'suggest', input: { text: text.slice(0, MAX_NOTE_CHARS), intent, profile, themeHints } },
    }
  );
  const data = parseJsonLoose<AiAnswer>(answer);
  const items: SuggestionItem[] = [];
  for (const item of asList(data?.versiculos)) {
    // Aceita {"ref","motivo"} ou só a referência em texto.
    const entry = (typeof item === 'object' && item !== null ? item : { ref: item }) as {
      ref?: unknown;
      motivo?: unknown;
    };
    const ref = asText(entry.ref);
    if (!ref) continue;
    const [verse] = await resolveReferences(db, [ref]);
    if (!verse) continue; // referência inventada ou fora da Bíblia: fica de fora
    const key = `${verse.book_abbrev}:${verse.chapter}:${verse.verse}`;
    if (skip.has(key)) continue;
    skip.add(key);
    items.push({ verse, detail: asText(entry.motivo) || undefined });
    if (items.length >= 6) break;
  }
  return items;
}
