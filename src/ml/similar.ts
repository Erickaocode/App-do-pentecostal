import { tokenize } from './tokenize';

/**
 * Busca por semelhança (TF-IDF + cosseno): acha anotações antigas que falam do mesmo
 * assunto, mesmo sem a mesma frase. Palavras raras (que aparecem em poucas anotações)
 * pesam mais que as comuns. Tudo no aparelho.
 */
export interface SimilarDoc {
  id: number;
  text: string;
}

export interface SimilarIndex {
  idf: Map<string, number>;
  docs: { id: number; vector: Map<string, number> }[];
}

export interface SimilarHit {
  id: number;
  /** De 0 (nada em comum) a 1 (iguais). */
  score: number;
}

function termFrequency(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  // Pares de palavras e prefixos já repetem a palavra: aqui só as palavras contam.
  for (const t of tokens) if (!t.includes('_') && !t.endsWith('~')) tf.set(t, (tf.get(t) ?? 0) + 1);
  return tf;
}

function weigh(tf: Map<string, number>, idf: Map<string, number>): Map<string, number> {
  const vector = new Map<string, number>();
  let norm = 0;
  for (const [term, count] of tf) {
    const w = (1 + Math.log(count)) * (idf.get(term) ?? 0);
    if (w > 0) {
      vector.set(term, w);
      norm += w * w;
    }
  }
  norm = Math.sqrt(norm);
  if (norm > 0) for (const [term, w] of vector) vector.set(term, w / norm);
  return vector;
}

export function buildIndex(docs: SimilarDoc[]): SimilarIndex {
  const tfs = docs.map((d) => ({ id: d.id, tf: termFrequency(tokenize(d.text)) }));
  const df = new Map<string, number>();
  for (const { tf } of tfs) for (const term of tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  const idf = new Map<string, number>();
  // IDF suavizado: termo em todas as anotações ainda vale um pouco.
  for (const [term, n] of df) idf.set(term, Math.log((1 + docs.length) / (1 + n)) + 1);
  return { idf, docs: tfs.map(({ id, tf }) => ({ id, vector: weigh(tf, idf) })) };
}

/** As anotações mais parecidas com o texto, da mais parecida para a menos. */
export function findSimilar(
  index: SimilarIndex,
  text: string,
  options: { max?: number; minScore?: number; excludeId?: number } = {}
): SimilarHit[] {
  const { max = 3, minScore = 0.2, excludeId } = options;
  const query = weigh(termFrequency(tokenize(text)), index.idf);
  if (query.size === 0) return [];
  const hits: SimilarHit[] = [];
  for (const doc of index.docs) {
    if (doc.id === excludeId) continue;
    let score = 0;
    for (const [term, w] of query) score += w * (doc.vector.get(term) ?? 0);
    if (score >= minScore) hits.push({ id: doc.id, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, max);
}
