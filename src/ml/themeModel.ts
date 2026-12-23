import type { Theme } from '../suggest/themes';
import type { LearnedExample } from './feedback';
import { cloneModel, emptyModel, learn, predict, type NaiveBayesModel } from './naiveBayes';
import { tokenize } from './tokenize';

/**
 * Peso de cada fonte de treino. Os gatilhos são poucas palavras escolhidas a dedo para cada
 * tema, então valem mais que uma palavra qualquer de um exemplo (peso 6: o acerto no 1º
 * palpite subiu de 39% para 48% na avaliação; acima disso quase não melhora).
 */
const WEIGHT = { name: 2, trigger: 6, example: 3, verse: 1, personal: 2 };

/**
 * Modelo de temas treinado com o que o app já sabe: nome e gatilhos de cada tema e as
 * frases de exemplo. `verseTexts` (opcional) junta o texto dos versículos-chave do tema.
 */
export function trainThemeModel(
  themes: Theme[],
  examples: Record<string, string[]>,
  verseTexts: Record<string, string[]> = {}
): NaiveBayesModel {
  const model = emptyModel();
  for (const theme of themes) {
    learn(model, tokenize(theme.name), theme.name, WEIGHT.name);
    for (const trigger of theme.triggers) learn(model, tokenize(trigger), theme.name, WEIGHT.trigger);
    for (const sentence of examples[theme.name] ?? []) learn(model, tokenize(sentence), theme.name, WEIGHT.example);
    for (const text of verseTexts[theme.name] ?? []) learn(model, tokenize(text), theme.name, WEIGHT.verse);
  }
  return model;
}

/**
 * Modelo ajustado para a pessoa: o modelo base mais os textos dela que levaram a inserir um
 * versículo de um tema. Quem escreve "luta" pensando em batalha espiritual ensina isso ao app.
 * Exemplos de temas que não existem mais são ignorados.
 */
export function personalize(base: NaiveBayesModel, examples: LearnedExample[]): NaiveBayesModel {
  const model = cloneModel(base);
  for (const { tokens, theme } of examples) {
    if (base.docs[theme] !== undefined) learn(model, tokens, theme, WEIGHT.personal);
  }
  return model;
}

export interface ThemeGuess {
  theme: string;
  probability: number;
}

/**
 * Temas prováveis de um texto. Só entra palpite com chance mínima (`minProbability`) e
 * apoiado em pelo menos `minTokens` atributos conhecidos: texto curto demais não dá palpite.
 */
export function guessThemes(
  model: NaiveBayesModel,
  text: string,
  options: { max?: number; minProbability?: number; minTokens?: number } = {}
): ThemeGuess[] {
  const { max = 3, minProbability = 0.25, minTokens = 2 } = options;
  const tokens = tokenize(text);
  if (tokens.filter((t) => model.vocab[t]).length < minTokens) return [];
  return predict(model, tokens)
    .filter((p) => p.probability >= minProbability)
    .slice(0, max)
    .map((p) => ({ theme: p.label, probability: p.probability }));
}
