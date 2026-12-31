import type { SQLiteDatabase } from 'expo-sqlite';
import { getVersesByRefs } from '../db/bibleQueries';
import { getSetting, setSetting } from '../db/userQueries';
import { themes } from '../suggest/themes';
import { themeExamples } from './examples';
import {
  parseFeedback,
  recordPicked,
  recordShown,
  serializeFeedback,
  type FeedbackState,
} from './feedback';
import type { NaiveBayesModel } from './naiveBayes';
import { guessThemes, personalize, trainThemeModel } from './themeModel';
import { tokenize } from './tokenize';

/**
 * O "cérebro" do app: o modelo de temas (treinado no próprio aparelho) e o registro do que a
 * pessoa insere. Fica em memória depois da primeira vez; o registro é salvo no banco dela.
 */
const FEEDBACK_KEY = 'mlFeedback';

/** Modelo base por Bíblia. O app usa sempre a versão padrão (`themeDb`), para os temas não oscilarem. */
const baseCache = new WeakMap<SQLiteDatabase, Promise<NaiveBayesModel>>();
const feedbackCache = new WeakMap<SQLiteDatabase, Promise<FeedbackState>>();
/** Modelo pessoal pronto, refeito quando o registro ganha exemplos novos ou o modelo base muda. */
const personalCache = new WeakMap<
  FeedbackState,
  { base: NaiveBayesModel; examples: number; model: NaiveBayesModel }
>();

async function buildBase(bibleDb: SQLiteDatabase): Promise<NaiveBayesModel> {
  const verseTexts: Record<string, string[]> = {};
  for (const theme of themes) {
    const rows = await getVersesByRefs(bibleDb, theme.verses).catch(() => []);
    verseTexts[theme.name] = rows.map((r) => r.text);
  }
  return trainThemeModel(themes, themeExamples, verseTexts);
}

/** Modelo de temas sem o ajuste da pessoa (para quem só tem a Bíblia em mãos). */
export function baseModel(bibleDb: SQLiteDatabase): Promise<NaiveBayesModel> {
  let promise = baseCache.get(bibleDb);
  if (!promise) {
    promise = buildBase(bibleDb);
    baseCache.set(bibleDb, promise);
    promise.catch(() => baseCache.delete(bibleDb));
  }
  return promise;
}

export function loadFeedback(userDb: SQLiteDatabase): Promise<FeedbackState> {
  let promise = feedbackCache.get(userDb);
  if (!promise) {
    promise = getSetting(userDb, FEEDBACK_KEY).then(parseFeedback, () => {
      // Leitura falhou: um estado vazio serve para agora, mas não fica guardado nem é gravado
      // (gravar por cima apagaria tudo o que a pessoa ensinou).
      feedbackCache.delete(userDb);
      const empty = parseFeedback(null);
      unreadable.add(empty);
      return empty;
    });
    feedbackCache.set(userDb, promise);
  }
  return promise;
}

/** Estados vazios de uma leitura que falhou: nunca vão para o banco. */
const unreadable = new WeakSet<FeedbackState>();

/** Gravações em fila: duas seguidas nunca se atropelam. */
let saving: Promise<void> = Promise.resolve();
function save(userDb: SQLiteDatabase, state: FeedbackState): Promise<void> {
  if (unreadable.has(state)) return saving;
  saving = saving
    .then(() => setSetting(userDb, FEEDBACK_KEY, serializeFeedback(state)))
    .catch(() => {});
  return saving;
}

/** Modelo de temas já ajustado para a pessoa. */
export async function themeModel(bibleDb: SQLiteDatabase, userDb: SQLiteDatabase): Promise<NaiveBayesModel> {
  const [base, feedback] = await Promise.all([baseModel(bibleDb), loadFeedback(userDb)]);
  if (feedback.examples.length === 0) return base;
  const cached = personalCache.get(feedback);
  if (cached && cached.base === base && cached.examples === feedback.examples.length) return cached.model;
  const model = personalize(base, feedback.examples);
  personalCache.set(feedback, { base, examples: feedback.examples.length, model });
  return model;
}

/**
 * Tema do texto só quando o modelo tem bastante certeza (60%+). Serve para aprender com
 * versículos que não vieram de um grupo de tema (ex.: os do EKS AI) sem ensinar errado.
 */
export async function confidentTheme(
  bibleDb: SQLiteDatabase,
  userDb: SQLiteDatabase,
  text: string
): Promise<string | undefined> {
  const model = await themeModel(bibleDb, userDb);
  return guessThemes(model, text, { max: 1, minProbability: 0.6 })[0]?.theme;
}

/** As sugestões apareceram na tela. */
export async function noteShown(userDb: SQLiteDatabase, verseKeys: string[], themeNames: string[]): Promise<void> {
  const state = await loadFeedback(userDb);
  recordShown(state, verseKeys, themeNames);
  await save(userDb, state);
}

/** A pessoa inseriu um versículo; o texto da anotação vira exemplo (só os atributos). */
export async function notePicked(
  userDb: SQLiteDatabase,
  verseKey: string,
  theme: string | undefined,
  noteText: string
): Promise<void> {
  const state = await loadFeedback(userDb);
  recordPicked(state, verseKey, theme, theme ? tokenize(noteText) : []);
  personalCache.delete(state);
  await save(userDb, state);
}

/** Apaga tudo que o app aprendeu com a pessoa. */
export async function forgetLearning(userDb: SQLiteDatabase): Promise<void> {
  const state = await loadFeedback(userDb);
  state.verses = Object.create(null);
  state.themes = Object.create(null);
  state.examples = [];
  personalCache.delete(state);
  await save(userDb, state);
}
