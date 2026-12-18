/**
 * O que a pessoa fez com as sugestões: quais versículos viu e quais inseriu na anotação.
 * Com isso o app aprende o gosto dela (aprendizado online), tudo guardado só no aparelho.
 */
export interface VerseStats {
  /** Quantas vezes apareceu nas sugestões. */
  shown: number;
  /** Quantas vezes foi inserido na anotação. */
  picked: number;
}

export interface LearnedExample {
  /** Atributos do texto da anotação (tokenize), nunca o texto inteiro. */
  tokens: string[];
  /** Tema do grupo de onde a pessoa inseriu o versículo. */
  theme: string;
}

export interface FeedbackState {
  verses: Record<string, VerseStats>;
  themes: Record<string, VerseStats>;
  examples: LearnedExample[];
}

/** Limites para o registro não crescer sem fim. */
export const MAX_VERSES = 500;
export const MAX_EXAMPLES = 200;
const MAX_TOKENS_PER_EXAMPLE = 60;

export function emptyFeedback(): FeedbackState {
  return { verses: Object.create(null), themes: Object.create(null), examples: [] };
}

function bump(map: Record<string, VerseStats>, key: string, field: keyof VerseStats): void {
  const stats = (map[key] ??= { shown: 0, picked: 0 });
  stats[field] += 1;
}

/** Tira os versículos menos vistos quando o registro passa do limite. */
function trim(map: Record<string, VerseStats>, max: number): void {
  const keys = Object.keys(map);
  if (keys.length <= max) return;
  keys
    .sort((a, b) => map[a].shown + map[a].picked * 3 - (map[b].shown + map[b].picked * 3))
    .slice(0, keys.length - max)
    .forEach((key) => delete map[key]);
}

/** As sugestões apareceram na tela. */
export function recordShown(state: FeedbackState, verseKeys: string[], themes: string[] = []): void {
  for (const key of new Set(verseKeys)) bump(state.verses, key, 'shown');
  for (const theme of new Set(themes)) bump(state.themes, theme, 'shown');
  trim(state.verses, MAX_VERSES);
}

/** A pessoa inseriu um versículo. Com tema e texto, o modelo de temas aprende o exemplo. */
export function recordPicked(
  state: FeedbackState,
  verseKey: string,
  theme?: string,
  tokens: string[] = []
): void {
  bump(state.verses, verseKey, 'picked');
  trim(state.verses, MAX_VERSES);
  if (!theme) return;
  bump(state.themes, theme, 'picked');
  if (tokens.length > 0) {
    state.examples.push({ tokens: tokens.slice(0, MAX_TOKENS_PER_EXAMPLE), theme });
    if (state.examples.length > MAX_EXAMPLES) state.examples.splice(0, state.examples.length - MAX_EXAMPLES);
  }
}

/**
 * Nota de 0 a 1: chance de a pessoa inserir, pela média de uma distribuição Beta com
 * palpite inicial de 1 em 10. Sem histórico, todos ficam com a mesma nota (0,1).
 */
export function preference(stats: VerseStats | undefined): number {
  const picked = stats?.picked ?? 0;
  // Inserido sem ter aparecido (ex.: registro antigo) conta como visto.
  const shown = Math.max(stats?.shown ?? 0, picked);
  return (picked + 1) / (shown + 10);
}

function validStats(value: unknown): value is VerseStats {
  const v = value as VerseStats;
  return (
    typeof v === 'object' && v !== null &&
    Number.isInteger(v.shown) && v.shown >= 0 &&
    Number.isInteger(v.picked) && v.picked >= 0
  );
}

function statsMap(value: unknown): Record<string, VerseStats> {
  const map: Record<string, VerseStats> = Object.create(null);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return map;
  for (const [key, stats] of Object.entries(value)) {
    if (validStats(stats)) map[key] = { shown: stats.shown, picked: stats.picked };
  }
  return map;
}

/** Lê o registro guardado; partes estragadas são descartadas, sem derrubar o resto. */
export function parseFeedback(raw: string | null): FeedbackState {
  if (!raw) return emptyFeedback();
  try {
    const data = JSON.parse(raw) as Partial<FeedbackState>;
    const examples = (Array.isArray(data.examples) ? data.examples : [])
      .filter(
        (e): e is LearnedExample =>
          typeof e?.theme === 'string' &&
          Array.isArray(e.tokens) &&
          e.tokens.every((t: unknown) => typeof t === 'string')
      )
      .slice(-MAX_EXAMPLES)
      .map((e) => ({ tokens: e.tokens.slice(0, MAX_TOKENS_PER_EXAMPLE), theme: e.theme }));
    return { verses: statsMap(data.verses), themes: statsMap(data.themes), examples };
  } catch {
    return emptyFeedback();
  }
}

export function serializeFeedback(state: FeedbackState): string {
  return JSON.stringify(state);
}
