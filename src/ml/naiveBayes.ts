import { countTokens } from './tokenize';

/**
 * Classificador Naive Bayes multinomial: aprende com exemplos (texto → rótulo) contando
 * quantas vezes cada atributo aparece em cada rótulo. É pequeno, rápido e aprende aos
 * poucos (`learn` pode ser chamado a qualquer hora), por isso cabe dentro do celular.
 */
export interface NaiveBayesModel {
  /** Quantos exemplos cada rótulo já viu. */
  docs: Record<string, number>;
  /** Contagem de cada atributo em cada rótulo. */
  counts: Record<string, Record<string, number>>;
  /** Total de atributos de cada rótulo. */
  totals: Record<string, number>;
  /** Todos os atributos conhecidos. */
  vocab: Record<string, true>;
}

export interface Prediction {
  label: string;
  /** Probabilidade entre 0 e 1 (somando todos os rótulos dá 1). */
  probability: number;
}

export function emptyModel(): NaiveBayesModel {
  return { docs: {}, counts: {}, totals: {}, vocab: {} };
}

/** Ensina um exemplo. `weight` > 1 conta o exemplo como se tivesse sido visto várias vezes. */
export function learn(model: NaiveBayesModel, tokens: string[], label: string, weight = 1): void {
  if (tokens.length === 0 || weight <= 0) return;
  model.docs[label] = (model.docs[label] ?? 0) + weight;
  const counts = (model.counts[label] ??= {});
  for (const [token, n] of countTokens(tokens)) {
    counts[token] = (counts[token] ?? 0) + n * weight;
    model.totals[label] = (model.totals[label] ?? 0) + n * weight;
    model.vocab[token] = true;
  }
}

/** Rótulos do mais provável para o menos provável. Texto sem atributo conhecido não tem palpite. */
export function predict(model: NaiveBayesModel, tokens: string[]): Prediction[] {
  const labels = Object.keys(model.docs);
  const known = tokens.filter((t) => model.vocab[t]);
  if (labels.length === 0 || known.length === 0) return [];
  const vocabSize = Object.keys(model.vocab).length;
  const allDocs = labels.reduce((n, l) => n + model.docs[l], 0);
  const scores = labels.map((label) => {
    const counts = model.counts[label] ?? {};
    const total = model.totals[label] ?? 0;
    // Suavização de Laplace: atributo nunca visto no rótulo não zera a chance.
    let score = Math.log(model.docs[label] / allDocs);
    for (const token of known) score += Math.log(((counts[token] ?? 0) + 1) / (total + vocabSize));
    return { label, score };
  });
  // Softmax estável: subtrai o maior antes do exp para não estourar.
  const max = Math.max(...scores.map((s) => s.score));
  const exps = scores.map((s) => ({ label: s.label, e: Math.exp(s.score - max) }));
  const sum = exps.reduce((n, s) => n + s.e, 0);
  return exps
    .map((s) => ({ label: s.label, probability: s.e / sum }))
    .sort((a, b) => b.probability - a.probability);
}
