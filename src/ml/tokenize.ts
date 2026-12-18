import { isStopword, normalize, stem } from '../suggest/text';

/**
 * Transforma um texto em "atributos" que o aprendizado de máquina entende: radicais das
 * palavras ("preocupado" → "preocup") e pares de palavras vizinhas ("sem_paz"), que pegam
 * expressões que uma palavra sozinha não mostra.
 */
export function tokenize(text: string): string[] {
  const words = normalize(text)
    .split(' ')
    .filter((w) => w.length >= 3 && !isStopword(w) && !/^\d+$/.test(w))
    .map(stem);
  const tokens = [...words];
  for (const w of words) if (w.length >= 6) tokens.push(`${w.slice(0, 5)}~`);
  for (let i = 0; i + 1 < words.length; i += 1) tokens.push(`${words[i]}_${words[i + 1]}`);
  return tokens;
}

/** Quantas vezes cada atributo aparece no texto. */
export function countTokens(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  return counts;
}
