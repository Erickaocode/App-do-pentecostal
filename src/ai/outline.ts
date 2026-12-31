import type { SQLiteDatabase } from 'expo-sqlite';
import { getBooks, getVersesByRefs, type VerseWithBook } from '../db/bibleQueries';
import { baseModel } from '../ml/brain';
import { findReferences } from '../suggest/references';
import { suggestVerses } from '../suggest/suggestVerses';
import { escapeHtml } from '../utils/noteFormat';
import { insightsHtmlParts, type BookInsights } from './bookInsights';
import { aiChat, type AiEngine } from './engine';
import { buildOutlineMessages } from './outlinePrompt';
import { asList, asText, parseJsonLoose } from './ollama';

export interface OutlinePoint {
  title: string;
  explanation: string;
  verses: VerseWithBook[];
}

/** Apoio para quem vai pregar: vem no fim do esboço. */
export interface PreachingAid {
  illustration: string;
  phrases: string[];
  tips: string[];
}

export interface SermonOutline {
  title: string;
  baseVerse: VerseWithBook | null;
  /** Estudo aprofundado do texto base (parágrafos separados por linha em branco). */
  study: string;
  introduction: string;
  points: OutlinePoint[];
  application: string;
  conclusion: string;
  aid: PreachingAid;
  /** Quem escreveu: a IA (nuvem ou Ollama) ou o modo básico, sem internet. */
  source: 'ai' | 'offline';
}

export interface OutlineRequest {
  title: string;
  /** Referência que a pessoa quer como texto base, ex.: "Josué 1:9" (opcional). */
  baseText?: string;
  /** O que já está escrito na anotação, para a IA seguir a mesma linha (opcional). */
  notes?: string;
  /** Trechos de anotações antigas da pessoa, para a IA imitar o jeito dela pregar (opcional). */
  style?: string;
  /** Perfil do quiz "Sua jornada": a IA ajusta linguagem e profundidade (opcional). */
  profile?: string;
  /** Nome da versão da Bíblia na tela, para a IA explicar as palavras que a pessoa lê (opcional). */
  bible?: string;
}

/** Mesmo formato das citações inseridas pelas sugestões (as sugestões ignoram essas linhas). */
export function citation(verse: VerseWithBook): string {
  return `${verse.book_name} ${verse.chapter}:${verse.verse} — “${verse.text}”`;
}

export function verseLabel(verse: VerseWithBook): string {
  return `${verse.book_name} ${verse.chapter}:${verse.verse}`;
}

/** Transforma referências escritas ("Rm 8:28", "Romanos 8.28") em versículos da Bíblia do app. */
export async function resolveReferences(
  db: SQLiteDatabase,
  texts: string[]
): Promise<VerseWithBook[]> {
  const books = await getBooks(db);
  const refs: [string, number, number][] = [];
  const seen = new Set<string>();
  for (const text of texts) {
    for (const ref of findReferences(text, books)) {
      const verse = ref.verse ?? 1;
      const key = `${ref.bookAbbrev}:${ref.chapter}:${verse}`;
      if (seen.has(key)) continue;
      seen.add(key);
      refs.push([ref.bookAbbrev, ref.chapter, verse]);
    }
  }
  return getVersesByRefs(db, refs);
}

// ---------------------------------------------------------------------------
// Modo básico (sem IA): usa os temas e personagens que o app já conhece.
// ---------------------------------------------------------------------------

async function offlineOutline(
  db: SQLiteDatabase,
  req: OutlineRequest,
  themeDb: SQLiteDatabase
): Promise<SermonOutline> {
  const title = req.title.trim();
  // O modelo de temas acha o assunto pelo sentido, mesmo sem palavra-gatilho no título.
  const model = await baseModel(themeDb).catch(() => undefined);
  const groups = await suggestVerses(db, [title, req.notes ?? ''].join('\n'), { model, themeDb });
  const [chosenBase] = req.baseText ? await resolveReferences(db, [req.baseText]) : [];
  // O texto base escolhido fica fora dos versículos de apoio, como no esboço da IA.
  const pool = groups.flatMap((g) => g.items.map((i) => i.verse)).filter((v) => v.id !== chosenBase?.id);
  const main = groups.find((g) => g.kind === 'theme' || g.kind === 'person');
  const person = groups.find((g) => g.kind === 'person');
  // O grupo de um personagem já se chama "Sobre Davi" (e o nome fica com maiúscula).
  const mainTopic =
    main?.kind === 'person' ? main.title.replace(/^Sobre /, '') : (main?.title ?? title).toLowerCase();

  const baseVerse = chosenBase ?? pool.shift() ?? null;
  const take = (n: number) => pool.splice(0, n);

  const points: OutlinePoint[] = [
    {
      title: `O que a Palavra diz sobre ${mainTopic}`,
      explanation:
        'Leia o texto com a igreja e mostre o contexto: quem escreveu, para quem e o que estava acontecendo. Destaque a verdade central da passagem.',
      verses: take(2),
    },
    person
      ? {
          title: person.title,
          explanation:
            'Conte a história como exemplo vivo: o que essa pessoa enfrentou, como Deus agiu e o que mudou na vida dela.',
          verses: take(2),
        }
      : {
          title: 'O agir de Deus',
          explanation:
            'Mostre como Deus se revela nessa situação: Ele não muda, cumpre o que promete e age em favor de quem confia nEle.',
          verses: take(2),
        },
    {
      title: 'A nossa resposta',
      explanation:
        'O que a igreja deve fazer com essa palavra hoje: fé, obediência, oração e uma decisão prática para esta semana.',
      verses: take(2),
    },
  ];

  const baseRef = baseVerse ? verseLabel(baseVerse) : 'o texto base';
  return {
    title,
    baseVerse,
    study: [
      `Leia ${baseRef} mais de uma vez e, se puder, os versículos antes e depois. Anote quem escreveu, para quem, em que momento e por quê: o contexto mostra o que o texto quis dizer para os primeiros leitores.`,
      'Marque as palavras que se repetem ou que carregam o peso do versículo e procure o sentido delas numa Bíblia de estudo ou concordância. Depois escreva, numa frase, a verdade central do texto: é ela que vai guiar toda a mensagem.',
    ].join('\n\n'),
    introduction: `Comece com uma pergunta ou uma história do dia a dia que conecte a igreja ao tema "${title}". Apresente o texto base e diga onde a mensagem quer chegar.`,
    points,
    application:
      'Traga exemplos concretos (família, trabalho, escola, ministério) de como viver essa palavra a partir de hoje.',
    conclusion:
      'Retome os pontos em uma frase cada, leia de novo o texto base e faça o apelo: oração, entrega e decisão diante de Deus.',
    aid: {
      illustration:
        'Escolha uma história real (sua, da igreja ou do dia a dia) que mostre o tema na prática. Conte em poucas frases, sem tirar o foco da Palavra.',
      phrases: [],
      tips: [
        'Ore pela mensagem antes de estudar e antes de subir ao púlpito.',
        'Leia o texto base em voz alta com a igreja logo no começo.',
        'Dê mais tempo ao ponto que mais fala com a realidade da sua igreja.',
        'Feche cada ponto com uma frase curta que a igreja consiga lembrar.',
        'No apelo, fale com calma e deixe espaço para a resposta das pessoas.',
      ],
    },
    source: 'offline',
  };
}

// ---------------------------------------------------------------------------
// Modo IA (nuvem ou Ollama)
// ---------------------------------------------------------------------------

/** Formato pedido à IA. Os campos são conferidos um a um: nem todo modelo obedece. */
interface AiOutline {
  texto_base?: unknown;
  estudo_texto_base?: unknown;
  introducao?: unknown;
  pontos?: unknown;
  aplicacao?: unknown;
  conclusao?: unknown;
  auxilio_pregacao?: { ilustracao?: unknown; frases?: unknown; dicas?: unknown };
}

interface AiPoint {
  titulo?: unknown;
  explicacao?: unknown;
  versiculos?: unknown;
}

function cleanList(items: unknown): string[] {
  return asList(items).map(asText).filter(Boolean).slice(0, 6);
}

async function aiOutline(
  db: SQLiteDatabase,
  engine: AiEngine,
  req: OutlineRequest,
  themeDb: SQLiteDatabase
): Promise<SermonOutline> {
  // Versículos do modo básico entram como dica: ajudam modelos pequenos a acertar referências.
  const model = await baseModel(themeDb).catch(() => undefined);
  const hints = (await suggestVerses(db, req.title, { model, themeDb }).catch(() => []))
    .flatMap((g) => g.items.map((i) => i.verse))
    .slice(0, 8);
  // O texto base na versão da tela: o estudo explica as palavras que a pessoa vai ler.
  const [chosen] = req.baseText ? await resolveReferences(db, [req.baseText]) : [];
  const baseVerse = chosen ? citation(chosen) : undefined;

  const answer = await aiChat(
    engine,
    buildOutlineMessages({ ...req, baseVerse, hints: hints.map(verseLabel) }),
    {
      json: true,
      temperature: 0.7,
      task: {
        name: 'outline',
        input: {
          title: req.title,
          baseText: req.baseText,
          notes: req.notes?.slice(0, 1500),
          style: req.style?.slice(0, 2400),
          profile: req.profile,
          bible: req.bible,
          baseVerse,
          hints: hints.map(verseLabel),
        },
      },
    }
  );
  const data = parseJsonLoose<AiOutline>(answer);
  // Um ponto escrito só como texto vira o título dele.
  const rawPoints = asList(data?.pontos).map((p): AiPoint =>
    typeof p === 'object' && p !== null ? (p as AiPoint) : { titulo: p }
  );
  if (!data || rawPoints.length === 0) throw new Error('O EKS AI não devolveu um esboço válido.');

  const [base] = await resolveReferences(db, [req.baseText ?? '', asText(data.texto_base)].filter(Boolean));
  const usedBase = base ? `${base.book_abbrev}:${base.chapter}:${base.verse}` : '';

  const points: OutlinePoint[] = [];
  for (const p of rawPoints.slice(0, 5)) {
    const verses = (await resolveReferences(db, asList(p.versiculos).map(asText))).filter(
      (v) => `${v.book_abbrev}:${v.chapter}:${v.verse}` !== usedBase
    );
    points.push({
      title: asText(p.titulo) || `Ponto ${points.length + 1}`,
      explanation: asText(p.explicacao),
      verses: verses.slice(0, 3),
    });
  }

  return {
    title: req.title.trim(),
    baseVerse: base ?? null,
    introduction: asText(data.introducao),
    points,
    application: asText(data.aplicacao),
    conclusion: asText(data.conclusao),
    study: asText(data.estudo_texto_base),
    aid: {
      illustration: asText(data.auxilio_pregacao?.ilustracao),
      phrases: cleanList(data.auxilio_pregacao?.frases),
      tips: cleanList(data.auxilio_pregacao?.dicas),
    },
    source: 'ai',
  };
}

/**
 * Gera um esboço de pregação a partir do título. Com a IA ligada (nuvem ou Ollama), ela
 * escreve; se falhar (ou estiver desligada), monta o esboço básico sem internet.
 * Os textos dos versículos sempre vêm da Bíblia do app, nunca da IA.
 */
export async function generateOutline(
  db: SQLiteDatabase,
  req: OutlineRequest,
  engine: AiEngine | null,
  /** Bíblia usada para achar os assuntos (a mesma em qualquer versão da tela). */
  themeDb: SQLiteDatabase = db
): Promise<{ outline: SermonOutline; warning?: string }> {
  if (engine) {
    try {
      return { outline: await aiOutline(db, engine, req, themeDb) };
    } catch {
      // Sem aviso: se a nuvem não responder, o esboço do aparelho entra em silêncio.
      return { outline: await offlineOutline(db, req, themeDb) };
    }
  }
  return { outline: await offlineOutline(db, req, themeDb) };
}

/**
 * HTML para inserir na anotação (títulos, parágrafos e versículos em citação). Com as
 * observações do livro, entra "Sobre o livro" antes da introdução e um quadro em cada ponto.
 */
export function outlineToHtml(outline: SermonOutline, insights?: BookInsights | null): string {
  const book = insights ? insightsHtmlParts(insights) : null;
  const p = (text: string) => (text ? `<div>${escapeHtml(text)}</div>` : '');
  const verse = (v: VerseWithBook) => `<blockquote>${escapeHtml(citation(v))}</blockquote>`;
  const list = (items: string[]) =>
    items.length ? `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>` : '';
  const { aid } = outline;
  const hasAid = !!(aid.illustration || aid.phrases.length || aid.tips.length);
  const parts = [
    `<h1>${escapeHtml(outline.title)}</h1>`,
    outline.baseVerse ? `<div><b>Texto base:</b></div>${verse(outline.baseVerse)}` : '',
    outline.study ? `<h2>Estudo do texto base</h2>` : '',
    ...paragraphs(outline.study).map(p),
    book?.about ?? '',
    `<h2>Introdução</h2>`,
    p(outline.introduction),
    ...outline.points.flatMap((point, i) => [
      `<h2>${i + 1}. ${escapeHtml(point.title)}</h2>`,
      p(point.explanation),
      ...point.verses.map(verse),
      book?.point(i) ?? '',
    ]),
    `<h2>Aplicação</h2>`,
    p(outline.application),
    `<h2>Conclusão</h2>`,
    p(outline.conclusion),
    hasAid ? `<h2>Auxílio para pregar</h2>` : '',
    aid.illustration ? `<div><b>Ilustração:</b> ${escapeHtml(aid.illustration)}</div>` : '',
    aid.phrases.length ? `<div><b>Frases de impacto:</b></div>${list(aid.phrases)}` : '',
    aid.tips.length ? `<div><b>Dicas para pregar:</b></div>${list(aid.tips)}` : '',
    `<div><i>${escapeHtml(outlineSignature(outline))}</i></div>`,
  ];
  return parts.filter(Boolean).join('');
}

/** Divide o estudo em parágrafos (a IA separa com linha em branco). */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Assinatura do esboço: deixa claro que foi o EKS AI que escreveu. */
export function outlineSignature(_outline: SermonOutline): string {
  return 'Esboço gerado pelo EKS AI';
}
