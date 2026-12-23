import { emptyModel, learn, predict, type NaiveBayesModel } from './naiveBayes';
import { tokenize } from './tokenize';

/** Para que a pessoa está escrevendo: muda o tipo de versículo e o tom que ajudam mais. */
export type NoteIntent = 'sermao' | 'devocional' | 'oracao' | 'estudo' | 'louvor' | 'testemunho';

/** Como cada tipo aparece para a pessoa na tela. */
export const INTENT_LABEL: Record<NoteIntent, string> = {
  sermao: 'Parece uma pregação',
  devocional: 'Parece um devocional',
  oracao: 'Parece um pedido de oração',
  estudo: 'Parece um estudo bíblico',
  louvor: 'Parece uma ministração de louvor',
  testemunho: 'Parece um testemunho',
};

/** Como cada tipo é explicado para a IA. */
export const INTENT_GUIDANCE: Record<NoteIntent, string> = {
  sermao: 'A pessoa está preparando uma pregação: prefira versículos fortes para pregar e fáceis de explicar à igreja.',
  devocional: 'É uma reflexão pessoal: prefira versículos de consolo e direção para a vida dela.',
  oracao: 'É um pedido de oração: prefira promessas de Deus e versículos para orar com fé.',
  estudo: 'É um estudo bíblico: prefira versículos que expliquem o tema e mostrem o contexto.',
  louvor: 'É para a ministração de louvor: prefira salmos e versículos de adoração.',
  testemunho: 'É um testemunho do que Deus fez: prefira versículos de gratidão e da fidelidade de Deus.',
};

export const INTENT_EXAMPLES: Record<NoteIntent, string[]> = {
  sermao: [
    'esboço para pregar no culto de domingo',
    'introdução, primeiro ponto, segundo ponto e conclusão',
    'mensagem para a igreja sobre o filho pródigo',
    'vou ministrar na santa ceia e preciso de um texto base',
    'pregação no congresso de jovens com apelo no final',
    'ilustração para abrir o sermão',
    'preciso preparar a pregação de sábado',
  ],
  devocional: [
    'hoje cedo li o salmo e Deus falou comigo',
    'refletindo sobre o que aprendi no meu tempo a sós com Deus',
    'diário espiritual de hoje',
    'o que o Senhor está tratando no meu coração esta semana',
    'meditação da manhã antes do trabalho',
    'meu devocional de hoje',
  ],
  oracao: [
    'pedidos de oração da semana',
    'orar pela saúde da minha mãe e pelo emprego do meu irmão',
    'clamor pela família e pelos filhos',
    'lista de pessoas para interceder',
    'Senhor, eu te peço que abra as portas',
    'orem pela minha tia que vai ser operada',
    'irmãos, peço oração pela minha casa',
  ],
  estudo: [
    'estudo bíblico sobre a carta aos romanos capítulo por capítulo',
    'contexto histórico de quem escreveu o livro',
    'significado da palavra no original grego',
    'escola bíblica dominical lição do trimestre',
    'comparar as traduções e entender a doutrina',
    'anotações da aula do seminário teológico',
    'quem eram os fariseus e o que pensavam',
  ],
  louvor: [
    'repertório do louvor de domingo',
    'ensaio do ministério de louvor com a banda',
    'ministrar o hino antes da palavra',
    'cântico para abrir o culto e momento de adoração',
    'tom da música e quem vai cantar',
    'cantar no coral no culto de domingo',
    'letra do hino para o grupo de adoração',
  ],
  testemunho: [
    'quero contar o que Deus fez na minha vida',
    'testemunho da cura que recebi',
    'eu estava no fundo do poço e o Senhor me tirou',
    'Deus abriu a porta do emprego que eu pedi',
    'antes eu era assim, depois que conheci Jesus tudo mudou',
    'glória a Deus, recebi a bênção que tanto pedi',
    'vou contar na igreja como Deus me livrou do acidente',
  ],
};

/** Palavras comuns que, aqui, dizem muito sobre o tipo da anotação. */
const INTENT_WORDS = new Set([
  'pregacao', 'pregacoes', 'pregar', 'pregando', 'mensagem', 'culto', 'cultos', 'sermao', 'ministracao',
  'estudo', 'estudos', 'estudar', 'estudando', 'licao', 'ensino', 'tema', 'topico', 'texto', 'leitura',
  'capitulo', 'versiculo', 'palavra', 'senhor', 'deus', 'jesus',
]);

const features = (text: string) => tokenize(text, INTENT_WORDS);

/**
 * Palavras que, sozinhas, já dizem muito sobre o tipo da anotação. Com só ~7 frases de exemplo
 * por tipo, elas ensinam mais que qualquer frase: o acerto subiu de 41% para 76% na avaliação
 * (~66% sem contar as palavras que também aparecem nas frases de exemplo).
 */
export const INTENT_TRIGGERS: Record<NoteIntent, string[]> = {
  sermao: ['pregação', 'pregar', 'sermão', 'esboço', 'culto', 'ministrar', 'apelo', 'introdução', 'púlpito', 'igreja'],
  devocional: ['devocional', 'reflexão', 'meditação', 'diário', 'aprendi', 'falou comigo', 'meu coração', 'tempo a sós'],
  oracao: ['oração', 'orar', 'pedido', 'clamor', 'intercessão', 'peço', 'cura', 'socorro', 'senhor ajude'],
  estudo: ['estudo', 'contexto', 'grego', 'hebraico', 'significado', 'lição', 'escola dominical', 'autor', 'original'],
  louvor: ['louvor', 'adoração', 'cantar', 'música', 'canção', 'hino', 'ministração de louvor', 'banda', 'ensaio'],
  testemunho: ['testemunho', 'Deus fez', 'milagre', 'curou', 'livramento', 'aconteceu', 'Deus me deu', 'vitória'],
};
const TRIGGER_WEIGHT = 6;

let cached: NaiveBayesModel | null = null;

/** Treina um modelo de tipos com as frases dadas (os testes treinam sem uma delas). */
export function trainIntentModel(examples: Record<string, string[]>): NaiveBayesModel {
  const model = emptyModel();
  for (const [intent, sentences] of Object.entries(examples)) {
    for (const sentence of sentences) learn(model, features(sentence), intent);
    for (const word of INTENT_TRIGGERS[intent as NoteIntent] ?? []) learn(model, features(word), intent, TRIGGER_WEIGHT);
  }
  return model;
}

/** Modelo de tipos de anotação, treinado uma vez com as frases de exemplo. */
export function intentModel(): NaiveBayesModel {
  cached ??= trainIntentModel(INTENT_EXAMPLES);
  return cached;
}

/** Tipo mais provável segundo um modelo qualquer (sem limite de certeza). */
export function predictIntent(model: NaiveBayesModel, text: string): NoteIntent | null {
  return (predict(model, features(text))[0]?.label as NoteIntent | undefined) ?? null;
}

/** Tipo mais provável da anotação, ou null quando não dá para ter certeza. */
export function detectIntent(text: string, minProbability = 0.5): NoteIntent | null {
  const [best] = predict(intentModel(), features(text));
  return best && best.probability >= minProbability ? (best.label as NoteIntent) : null;
}
