import type { NaiveBayesModel } from './naiveBayes';
import { guessThemes } from './themeModel';

export interface ThemeCount {
  theme: string;
  /** Em quantas anotações o tema é o assunto principal. */
  count: number;
}

/**
 * Os assuntos mais presentes nas anotações: cada anotação conta para o tema principal
 * dela, quando o modelo tem certeza razoável (40%+). Mostra para a pessoa por onde a
 * caminhada dela tem passado.
 */
export function topicsOfNotes(model: NaiveBayesModel, texts: string[], max = 5): ThemeCount[] {
  const counts = new Map<string, number>();
  for (const text of texts) {
    const [best] = guessThemes(model, text, { max: 1, minProbability: 0.4 });
    if (best) counts.set(best.theme, (counts.get(best.theme) ?? 0) + 1);
  }
  return [...counts]
    .map(([theme, count]) => ({ theme, count }))
    .sort((a, b) => b.count - a.count || a.theme.localeCompare(b.theme))
    .slice(0, max);
}
