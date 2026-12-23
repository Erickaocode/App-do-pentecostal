import { countTokens } from './tokenize';

/**
 * Suavização: quanto um atributo nunca visto num rótulo ainda conta. Com 1 (Laplace) e um
 * vocabulário grande, todas as chances ficam parecidas; 0,1 deixa o palpite mais firme.
 */
const ALPHA = 0.1;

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

/** Mapa sem protótipo: palavras como "constructor" ou "toString" são só palavras. */
function bare<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

export function emptyModel(): NaiveBayesModel {
  return { docs: bare(), counts: bare(), totals: bare(), vocab: bare() };
}

/** Cópia independente (sem protótipo), para ajustar sem mexer no original. */
export function cloneModel(model: NaiveBayesModel): NaiveBayesModel {
  const copy = emptyModel();
  Object.assign(copy.docs, model.docs);
  Object.assign(copy.totals, model.totals);
  Object.assign(copy.vocab, model.vocab);
  for (const label of Object.keys(model.counts)) {
    copy.counts[label] = Object.assign(bare<number>(), model.counts[label]);
  }
  return copy;
}

/** Ensina um exemplo. `weight` > 1 conta o exemplo como se tivesse sido visto várias vezes. */
export function learn(model: NaiveBayesModel, tokens: string[], label: string, weight = 1): void {
  if (tokens.length === 0 || weight <= 0) return;
  model.docs[label] = (model.docs[label] ?? 0) + weight;
  const counts = (model.counts[label] ??= bare<number>());
  for (const [token, n] of countTokens(tokens)) {
    counts[token] = (counts[token] ?? 0) + n * weight;
    model.totals[label] = (model.totals[label] ?? 0) + n * weight;
    model.vocab[token] = true;
  }
}

/** Rótulos do mais provável para o menos provável. Texto sem atributo conhecido não tem palpite. */
export function predict(model: NaiveBayesModel, tokens: string[]): Prediction[] {
  // Rótulo sem nenhum exemplo não entra: com todos assim, a conta viraria 0/0 (NaN).
  const labels = Object.keys(model.docs).filter((l) => model.docs[l] > 0);
  const known = tokens.filter((t) => model.vocab[t]);
  if (labels.length === 0 || known.length === 0) return [];
  const vocabSize = Object.keys(model.vocab).length;
  const allDocs = labels.reduce((n, l) => n + model.docs[l], 0);
  const scores = labels.map((label) => {
    const counts = model.counts[label] ?? {};
    const total = model.totals[label] ?? 0;
    // Suavização: atributo nunca visto no rótulo não zera a chance.
    let score = Math.log(model.docs[label] / allDocs);
    for (const token of known) score += Math.log(((counts[token] ?? 0) + ALPHA) / (total + ALPHA * vocabSize));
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

/** Modelo em texto, para guardar nas configurações do aparelho. */
export function serializeModel(model: NaiveBayesModel): string {
  return JSON.stringify(model);
}

function isCountMap(value: unknown): value is Record<string, number> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)
  );
}

/** Lê um modelo guardado. Texto estragado ou adulterado vira null (e o app treina de novo). */
export function parseModel(raw: string | null): NaiveBayesModel | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<NaiveBayesModel>;
    if (!isCountMap(data.docs) || !isCountMap(data.totals)) return null;
    if (typeof data.counts !== 'object' || data.counts === null || Array.isArray(data.counts)) return null;
    if (!Object.values(data.counts).every(isCountMap)) return null;
    if (typeof data.vocab !== 'object' || data.vocab === null || Array.isArray(data.vocab)) return null;
    // Sem protótipo: um rótulo "__proto__" ou "constructor" vira só mais um rótulo.
    const clean = (obj: object) => Object.assign(Object.create(null), obj);
    const counts = clean({});
    for (const [label, map] of Object.entries(data.counts)) counts[label] = clean(map);
    return { docs: clean(data.docs), counts, totals: clean(data.totals), vocab: clean(data.vocab) };
  } catch {
    return null;
  }
}
