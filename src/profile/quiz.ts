/**
 * Quiz "Sua jornada": descobre em que fase da fé a pessoa está e como ela serve (pregação,
 * louvor, ensino). O EKS AI usa o resultado para falar do jeito certo com cada um:
 * com o recém-convertido, bases da fé e raízes na Palavra; com o pregador experiente,
 * profundidade no texto.
 */

export type FaithStage = 'novo' | 'crescendo' | 'maduro';
export type Level = 'inicio' | 'intermediario' | 'avancado';
export type Ministry = 'pregacao' | 'louvor' | 'ensino';

export interface Profile {
  faith: FaithStage;
  ministries: Ministry[];
  /** Só para quem prega. */
  preaching: Level | null;
  /** Só para quem canta ou ministra louvor. */
  worship: Level | null;
  /** Quando a pessoa fez o quiz (ISO). */
  doneAt: string;
}

export interface QuizOption {
  label: string;
  /** Pontos da resposta (perguntas de pontuação). */
  score?: number;
  /** Ministério escolhido (pergunta de ministérios). */
  ministry?: Ministry;
  /** Anula as outras opções (ex.: "Ainda não sirvo"). */
  exclusive?: boolean;
}

export interface QuizQuestion {
  id: string;
  /** Faixa da pergunta: decide quando ela aparece e para onde vão os pontos. */
  part: 'faith' | 'ministry' | 'preaching' | 'worship';
  title: string;
  hint?: string;
  multiple?: boolean;
  options: QuizOption[];
}

export const QUIZ: QuizQuestion[] = [
  {
    id: 'tempo',
    part: 'faith',
    title: 'Há quanto tempo você entregou sua vida a Jesus?',
    options: [
      { label: 'Menos de 1 ano', score: 0 },
      { label: 'De 1 a 3 anos', score: 1 },
      { label: 'De 3 a 10 anos', score: 2 },
      { label: 'Mais de 10 anos', score: 3 },
    ],
  },
  {
    id: 'batismo',
    part: 'faith',
    title: 'Você já foi batizado nas águas?',
    options: [
      { label: 'Ainda não', score: 0 },
      { label: 'Estou me preparando', score: 0 },
      { label: 'Sim', score: 2 },
    ],
  },
  {
    id: 'leitura',
    part: 'faith',
    title: 'Com que frequência você lê a Bíblia?',
    options: [
      { label: 'Estou começando agora', score: 0 },
      { label: 'Algumas vezes por semana', score: 1 },
      { label: 'Todos os dias', score: 2 },
    ],
  },
  {
    id: 'biblia-toda',
    part: 'faith',
    title: 'Você já leu a Bíblia inteira?',
    options: [
      { label: 'Ainda não', score: 0 },
      { label: 'Estou lendo', score: 1 },
      { label: 'Sim, uma vez', score: 2 },
      { label: 'Sim, várias vezes', score: 3 },
    ],
  },
  {
    id: 'salvacao',
    part: 'faith',
    title: 'Se alguém perguntasse "o que é a salvação?", você...',
    options: [
      { label: 'Ainda ficaria em dúvida', score: 0 },
      { label: 'Explicaria do meu jeito', score: 1 },
      { label: 'Explicaria com versículos', score: 2 },
    ],
  },
  {
    id: 'ministerios',
    part: 'ministry',
    title: 'Como você serve a Deus hoje?',
    hint: 'Pode marcar mais de uma.',
    multiple: true,
    options: [
      { label: 'Prego a Palavra', ministry: 'pregacao' },
      { label: 'Canto ou ministro louvor', ministry: 'louvor' },
      { label: 'Ensino (EBD, célula, discipulado)', ministry: 'ensino' },
      { label: 'Ainda não sirvo num ministério', exclusive: true },
    ],
  },
  {
    id: 'prega-tempo',
    part: 'preaching',
    title: 'Há quanto tempo você prega?',
    options: [
      { label: 'Estou sentindo o chamado / quase não preguei', score: 0 },
      { label: 'Menos de 2 anos', score: 1 },
      { label: 'De 2 a 5 anos', score: 2 },
      { label: 'Mais de 5 anos', score: 3 },
    ],
  },
  {
    id: 'prega-frequencia',
    part: 'preaching',
    title: 'Com que frequência você prega?',
    options: [
      { label: 'Raramente', score: 0 },
      { label: 'Uma ou duas vezes por mês', score: 1 },
      { label: 'Toda semana ou mais', score: 2 },
    ],
  },
  {
    id: 'prega-preparo',
    part: 'preaching',
    title: 'Como você prepara uma pregação?',
    options: [
      { label: 'Ainda não sei bem por onde começar', score: 0 },
      { label: 'Escolho um tema e alguns versículos', score: 1 },
      { label: 'Faço esboço: introdução, pontos e conclusão', score: 2 },
      { label: 'Estudo o contexto e o original e faço exposição', score: 3 },
    ],
  },
  {
    id: 'louvor-tempo',
    part: 'worship',
    title: 'Há quanto tempo você ministra louvor?',
    options: [
      { label: 'Estou começando', score: 0 },
      { label: 'De 1 a 3 anos', score: 1 },
      { label: 'Mais de 3 anos', score: 2 },
    ],
  },
  {
    id: 'louvor-ministracao',
    part: 'worship',
    title: 'Você fala ou ministra entre as músicas?',
    options: [
      { label: 'Nunca, só canto', score: 0 },
      { label: 'Às vezes', score: 1 },
      { label: 'Sempre', score: 2 },
    ],
  },
];

/** Respostas: id da pergunta → índices das opções marcadas. */
export type QuizAnswers = Record<string, number[]>;

function chosenMinistries(answers: QuizAnswers): Ministry[] {
  const question = QUIZ.find((q) => q.part === 'ministry');
  if (!question) return [];
  return (answers[question.id] ?? [])
    .map((i) => question.options[i]?.ministry)
    .filter((m): m is Ministry => !!m);
}

/** Perguntas que aparecem com as respostas atuais (pregação e louvor só para quem serve nisso). */
export function visibleQuestions(answers: QuizAnswers): QuizQuestion[] {
  const ministries = chosenMinistries(answers);
  return QUIZ.filter(
    (q) =>
      (q.part !== 'preaching' || ministries.includes('pregacao')) &&
      (q.part !== 'worship' || ministries.includes('louvor'))
  );
}

function partScore(answers: QuizAnswers, part: QuizQuestion['part']): { score: number; max: number } {
  let score = 0;
  let max = 0;
  for (const q of QUIZ.filter((item) => item.part === part)) {
    max += Math.max(...q.options.map((o) => o.score ?? 0));
    const [i] = answers[q.id] ?? [];
    score += q.options[i]?.score ?? 0;
  }
  return { score, max };
}

function level(answers: QuizAnswers, part: 'preaching' | 'worship'): Level {
  const { score, max } = partScore(answers, part);
  const ratio = max ? score / max : 0;
  return ratio < 0.4 ? 'inicio' : ratio < 0.75 ? 'intermediario' : 'avancado';
}

/** Transforma as respostas no perfil da pessoa. */
export function scoreQuiz(answers: QuizAnswers): Profile {
  const { score } = partScore(answers, 'faith');
  const [time] = answers.tempo ?? [];
  // Menos de 1 ano de conversão é recém-convertido, mesmo quem já lê bastante.
  const faith: FaithStage = time === 0 || score <= 4 ? 'novo' : score >= 10 && time >= 2 ? 'maduro' : 'crescendo';
  const ministries = chosenMinistries(answers);
  return {
    faith,
    ministries,
    preaching: ministries.includes('pregacao') ? level(answers, 'preaching') : null,
    worship: ministries.includes('louvor') ? level(answers, 'worship') : null,
    doneAt: new Date().toISOString(),
  };
}

export const FAITH_LABEL: Record<FaithStage, string> = {
  novo: 'Novo na fé',
  crescendo: 'Crescendo na fé',
  maduro: 'Maduro na fé',
};

export const LEVEL_LABEL: Record<Level, string> = {
  inicio: 'no início',
  intermediario: 'intermediário',
  avancado: 'avançado',
};

/** Frases curtas para mostrar o resultado (ex.: "Pregador intermediário"). */
export function profileTags(profile: Profile): string[] {
  const tags = [FAITH_LABEL[profile.faith]];
  if (profile.preaching) tags.push(`Pregação: ${LEVEL_LABEL[profile.preaching]}`);
  if (profile.worship) tags.push(`Louvor: ${LEVEL_LABEL[profile.worship]}`);
  if (profile.ministries.includes('ensino')) tags.push('Ensino');
  return tags;
}

/** Uma mensagem de acolhimento para o resultado do quiz. */
export function profileMessage(profile: Profile): string {
  if (profile.faith === 'novo') {
    return 'Que alegria ter você nessa caminhada! O EKS AI vai te ajudar a criar raízes firmes na Palavra, com explicações simples e as bases da fé.';
  }
  if (profile.faith === 'crescendo') {
    return 'Você já tem uma caminhada! O EKS AI vai te ajudar a aprofundar na Palavra e a crescer no seu chamado.';
  }
  return 'Sua caminhada é longa! O EKS AI vai trazer mais profundidade: contexto, termos originais e conexões entre os textos.';
}

const FAITH_GUIDE: Record<FaithStage, string> = {
  novo:
    'A pessoa é recém-convertida. Use linguagem simples e acolhedora e explique em poucas palavras os termos da fé ' +
    '(ex.: graça, santificação, arrependimento). Priorize as bases: salvação, arrependimento, oração, leitura da Bíblia, ' +
    'batismo, vida na igreja e santificação no dia a dia. Ajude-a a criar raízes na Palavra com aplicações práticas. ' +
    'Evite debates teológicos complexos.',
  crescendo:
    'A pessoa já caminha na fé há algum tempo. Aprofunde com equilíbrio, ligue os textos entre si e incentive a ' +
    'disciplina espiritual (oração, jejum, leitura) e o serviço na igreja.',
  maduro:
    'A pessoa é madura na fé. Pode aprofundar doutrina, contexto histórico, termos no hebraico e no grego e as ' +
    'conexões entre o Antigo e o Novo Testamento, sem explicar o básico.',
};

const PREACHING_GUIDE: Record<Level, string> = {
  inicio:
    'Ela está no início do chamado para pregar: prefira esboços simples e diretos, explique por que cada parte existe ' +
    'e dê dicas práticas (como ler o texto, postura, tempo de cada parte, como fazer o apelo).',
  intermediario:
    'Ela prega com alguma frequência: ajude a amadurecer na interpretação do texto, nas transições entre os pontos, ' +
    'nas ilustrações e na aplicação.',
  avancado:
    'Ela é pregadora experiente: traga profundidade exegética e homilética, termos originais e ângulos menos óbvios ' +
    'do texto, sem dicas básicas.',
};

const WORSHIP_GUIDE: Record<Level, string> = {
  inicio:
    'Ela canta ou ministra louvor e está começando: quando fizer sentido, ligue o tema à adoração, explique a base ' +
    'bíblica do louvor e cuide da vida devocional e da santidade de quem canta.',
  intermediario:
    'Ela ministra louvor: quando fizer sentido, sugira palavras curtas de ministração entre as músicas, sempre com ' +
    'base bíblica, e ligue o tema à adoração.',
  avancado:
    'Ela é ministra de louvor experiente: quando fizer sentido, traga a teologia da adoração e palavras de ' +
    'ministração com profundidade bíblica para conduzir a igreja.',
};

/** Instruções para o EKS AI se adaptar à pessoa (vão junto do pedido). Vazio sem quiz. */
export function profileGuidance(profile: Profile | null): string {
  if (!profile) return '';
  const lines = ['Sobre quem está usando o app:', FAITH_GUIDE[profile.faith]];
  if (profile.preaching) lines.push(PREACHING_GUIDE[profile.preaching]);
  if (profile.worship) lines.push(WORSHIP_GUIDE[profile.worship]);
  if (profile.ministries.includes('ensino')) {
    lines.push('Ela também ensina (EBD, célula ou discipulado): quando couber, traga perguntas para conversar em grupo.');
  }
  return lines.join('\n');
}
