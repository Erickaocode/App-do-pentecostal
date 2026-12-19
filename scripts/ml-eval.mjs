// Mede a qualidade do modelo de temas com validação cruzada "deixa um de fora": cada frase
// de exemplo é tirada do treino e o modelo tenta adivinhar o tema dela.
// Uso: node --import ./tests/register.mjs scripts/ml-eval.mjs
import { themeExamples } from '../src/ml/examples.ts';
import { guessThemes, trainThemeModel } from '../src/ml/themeModel.ts';
import { themes } from '../src/suggest/themes.ts';

const all = Object.entries(themeExamples).flatMap(([theme, list]) => list.map((sentence) => ({ theme, sentence })));
let top1 = 0;
let top3 = 0;
const misses = new Map();

for (const { theme, sentence } of all) {
  const examples = { ...themeExamples, [theme]: themeExamples[theme].filter((s) => s !== sentence) };
  const model = trainThemeModel(themes, examples);
  const guesses = guessThemes(model, sentence, { max: 3, minProbability: 0, minTokens: 1 }).map((g) => g.theme);
  if (guesses[0] === theme) top1 += 1;
  if (guesses.includes(theme)) top3 += 1;
  else misses.set(theme, (misses.get(theme) ?? 0) + 1);
}

const pct = (n) => `${((n / all.length) * 100).toFixed(1)}%`;
console.log(`Frases avaliadas: ${all.length}`);
console.log(`Acerto no 1º palpite: ${pct(top1)}`);
console.log(`Acerto entre os 3 primeiros: ${pct(top3)}`);
console.log('Temas que mais erram:');
for (const [theme, n] of [...misses].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`  ${n}× ${theme}`);

// Tipo da anotação (pregação, oração...), também deixando uma frase de fora por vez.
const { INTENT_EXAMPLES, predictIntent, trainIntentModel } = await import('../src/ml/intent.ts');
const intents = Object.entries(INTENT_EXAMPLES).flatMap(([intent, list]) => list.map((sentence) => ({ intent, sentence })));
let intentHits = 0;
for (const { intent, sentence } of intents) {
  const examples = { ...INTENT_EXAMPLES, [intent]: INTENT_EXAMPLES[intent].filter((s) => s !== sentence) };
  if (predictIntent(trainIntentModel(examples), sentence) === intent) intentHits += 1;
}
console.log(`\nTipo da anotação: ${((intentHits / intents.length) * 100).toFixed(1)}% de ${intents.length} frases`);
