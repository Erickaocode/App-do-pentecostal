import { escapeHtml } from '../utils/noteFormat';

/**
 * Observações do livro em PDF sobre um esboço já pronto: o esboço vem da Bíblia, e o livro
 * só aprofunda (é opcional). Aqui fica a parte sem tela nem rede: o pedido e a leitura da resposta.
 */

export interface BookInsights {
  /** 2 a 3 frases sobre o livro, para quem não o conhece. */
  about: string;
  /** false quando o livro não trata do tema do esboço. */
  covered: boolean;
  /** Observação de cada ponto, na ordem do esboço ('' quando o livro não diz nada). */
  points: string[];
}

export const NOT_COVERED_TEXT = 'Este livro não trata desse tema.';

/** Pedido para o EKS AI ler o livro e comentar cada ponto do esboço. */
export function insightsPrompt(topic: string, points: { title: string; explanation: string }[]): string {
  const list = points
    .map((p, i) => `${i + 1}. ${p.title}${p.explanation ? ` — ${p.explanation}` : ''}`)
    .join('\n');
  return [
    `Este é um esboço de pregação sobre "${topic}", feito com base na Bíblia:`,
    list,
    'Leia o livro e traga o que ele acrescenta a cada ponto: explicações do autor, observações, ilustrações ou aplicações.',
    'Cada observação em 2 a 4 frases, com a página de onde veio, assim: (p. 42).',
    'Se o livro não falar de um ponto, deixe a observação vazia. Não invente.',
    'Responda SOMENTE com JSON válido, neste formato:',
    `{
  "sobre_o_livro": "2 a 3 frases: o que o livro é e o que o autor ensina",
  "trata_do_tema": true,
  "observacoes": [{ "ponto": 1, "observacao": "..." }]
}`,
    'Use "trata_do_tema": false quando o livro não tiver nada sobre esse tema.',
  ].join('\n\n');
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parseJson(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const data = JSON.parse(raw.slice(start, end + 1));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

/** Lê a resposta do EKS AI. Devolve null quando ela não veio no formato pedido. */
export function parseInsights(raw: string, pointCount: number): BookInsights | null {
  const data = parseJson(raw);
  const about = text(data?.sobre_o_livro);
  if (!data || !about) return null;

  const points = Array.from({ length: pointCount }, () => '');
  const items = Array.isArray(data.observacoes) ? data.observacoes : [];
  items.forEach((item, order) => {
    const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
    const note = obj ? text(obj.observacao) : text(item);
    // O número do ponto vale mais que a ordem: nem todo modelo responde na sequência.
    const index = Number.isInteger(obj?.ponto) ? (obj!.ponto as number) - 1 : order;
    if (note && index >= 0 && index < pointCount && !points[index]) points[index] = note;
  });

  return { about, covered: data.trata_do_tema !== false, points };
}

/** Pedaços de HTML para inserir as observações junto com o esboço na anotação. */
export function insightsHtmlParts(insights: BookInsights): { about: string; point: (index: number) => string } {
  const about =
    `<h2>Sobre o livro</h2><div>${escapeHtml(insights.about)}</div>` +
    (insights.covered ? '' : `<div><i>${NOT_COVERED_TEXT}</i></div>`);
  return {
    about,
    point: (index) => {
      const note = insights.covered ? insights.points[index] : '';
      return note ? `<blockquote><b>Do livro:</b> ${escapeHtml(note)}</blockquote>` : '';
    },
  };
}
