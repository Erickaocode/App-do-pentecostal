import { preference, type FeedbackState } from './feedback';

interface Rankable {
  verse: { book_abbrev: string; chapter: number; verse: number };
}

/** Chave de um versículo no registro: "Fp:4:6". */
export function verseKey(verse: Rankable['verse']): string {
  return `${verse.book_abbrev}:${verse.chapter}:${verse.verse}`;
}

/**
 * Reordena os versículos de um grupo pelo gosto da pessoa: os que ela costuma inserir sobem,
 * os que ela sempre ignora descem. No empate fica a ordem original (a do motor do app).
 */
export function rankItems<T extends Rankable>(items: T[], feedback: FeedbackState): T[] {
  return items
    .map((item, index) => ({ item, index, score: preference(feedback.verses[verseKey(item.verse)]) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ item }) => item);
}

/** Aplica `rankItems` em cada grupo, sem mudar a ordem dos grupos. */
export function rankGroups<G extends { items: Rankable[] }>(groups: G[], feedback: FeedbackState): G[] {
  return groups.map((group) => ({ ...group, items: rankItems(group.items, feedback) }));
}

/**
 * Ordena só os grupos de tema pelo quanto a pessoa aproveita cada tema (Beta, como nos
 * versículos). Os outros grupos (EKS AI, trechos citados, palavras) ficam onde estão, e os
 * temas continuam ocupando as mesmas posições: só trocam de lugar entre si.
 */
export function rankThemeGroups<G extends { kind: string; title: string }>(groups: G[], feedback: FeedbackState): G[] {
  const slots = groups.map((g, i) => (g.kind === 'theme' ? i : -1)).filter((i) => i >= 0);
  const ranked = slots
    .map((i, order) => ({ group: groups[i], order, score: preference(feedback.themes[groups[i].title]) }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((x) => x.group);
  const result = [...groups];
  slots.forEach((slot, k) => {
    result[slot] = ranked[k];
  });
  return result;
}
