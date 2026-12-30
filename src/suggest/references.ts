import { normalize } from './text';

export interface CitedReference {
  bookAbbrev: string;
  chapter: number;
  verse: number | null;
  /** Último versículo de um trecho ("Romanos 2:1-4" → 4); null para um versículo só. */
  endVerse: number | null;
}

/** Trechos maiores que isso são, quase sempre, engano de digitação. */
const MAX_RANGE = 40;

/** Palavras que ligam o começo e o fim de um trecho: "1-4" vira "1 ate 4"; "1 a 4" também vale. */
const RANGE_WORDS = new Set(['ate', 'a']);

/** Outros jeitos comuns de escrever o nome de um livro, já sem acento. */
const ALIASES: Record<string, string[]> = {
  Sl: ['salmo'],
  Lm: ['lamentacoes'],
  Ct: ['cantares', 'canticos dos canticos', 'cantico dos canticos'],
  At: ['atos dos apostolos'],
  Ap: ['revelacao'],
};

interface BookPattern {
  abbrev: string;
  /** Nome completo (aceita só o capítulo) ou sigla (exige capítulo e versículo). */
  isName: boolean;
}

/**
 * Sem acento, "Jó" e "Jo" (João) ficam iguais. Antes de normalizar, o "Jó" acentuado vira
 * esta marca, e "Jo" sozinho fica sendo João, que é o jeito comum de citar ("Jo 3:16").
 */
const JOB_MARK = 'livrodejo';

function normalizeForReferences(text: string): string {
  // NFC junta o acento à letra: colado do Mac ou de um PDF, "ó" pode vir como "o" + acento.
  return normalize(text.normalize('NFC').replace(/(^|[^\p{L}])[Jj][óÓ](?![\p{L}])/gu, `$1${JOB_MARK}`));
}

/** "1 corintios" também se escreve "1corintios" e "i corintios" (romano é comum em pregações). */
const ROMAN = ['', 'i', 'ii', 'iii'];

function numberedForms(text: string): string[] {
  const match = /^([1-3]) ?(\S.*)$/.exec(text);
  if (!match) return [];
  const [, digit, rest] = match;
  return [`${digit}${rest}`, `${digit} ${rest}`, `${ROMAN[Number(digit)]} ${rest}`];
}

/** Tabela "como a pessoa escreve" → livro. */
function buildPatterns(books: { abbrev: string; name: string }[]): Map<string, BookPattern> {
  const patterns = new Map<string, BookPattern>();
  const add = (text: string, pattern: BookPattern) => {
    // Um nome de livro nunca é substituído por uma sigla igual a ele.
    if (patterns.get(text)?.isName && !pattern.isName) return;
    patterns.set(text, pattern);
  };
  for (const book of books) {
    const name = normalizeForReferences(book.name);
    add(name, { abbrev: book.abbrev, isName: true });
    for (const form of numberedForms(name)) add(form, { abbrev: book.abbrev, isName: true });
    for (const alias of ALIASES[book.abbrev] ?? []) add(alias, { abbrev: book.abbrev, isName: true });
    const abbrev = normalizeForReferences(book.abbrev);
    add(abbrev, { abbrev: book.abbrev, isName: false });
    // "1sm" também pode vir escrito "1 sm" ou "i sm".
    for (const form of numberedForms(abbrev)) add(form, { abbrev: book.abbrev, isName: false });
  }
  return patterns;
}

const patternCache = new WeakMap<object, Map<string, BookPattern>>();

/** Acha referências escritas na anotação: "Romanos 8:28", "Rm 8.28", "Salmo 23", "1 Sm 17:45". */
export function findReferences(
  text: string,
  books: { abbrev: string; name: string }[]
): CitedReference[] {
  let patterns = patternCache.get(books);
  if (!patterns) {
    patterns = buildPatterns(books);
    patternCache.set(books, patterns);
  }

  // Sem acentos; ":" e "." viram espaço, então "8:28" vira "8 28". O traço de um trecho
  // ("2:1-4") sumiria junto, por isso vira a palavra "ate" antes.
  const words = normalizeForReferences(text.replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1 ate ')).split(' ');
  const found: CitedReference[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < words.length; i += 1) {
    // Nomes de até 4 palavras ("cantico dos canticos", "1 samuel").
    for (let size = 4; size >= 1; size -= 1) {
      const written = words.slice(i, i + size).join(' ');
      const pattern = patterns.get(written);
      if (!pattern) continue;
      const chapter = Number(words[i + size]);
      const verseWord = words[i + size + 1];
      const verse = verseWord !== undefined && /^\d{1,3}$/.test(verseWord) ? Number(verseWord) : null;
      if (!Number.isInteger(chapter) || chapter < 1 || !/^\d{1,3}$/.test(words[i + size])) continue;
      if (!pattern.isName && verse === null) continue;
      if (verse === 0) continue; // "Jo 3:0" não existe
      let endVerse: number | null = null;
      const rangeWord = words[i + size + 2];
      const endWord = words[i + size + 3];
      if (verse !== null && RANGE_WORDS.has(rangeWord) && endWord !== undefined && /^\d{1,3}$/.test(endWord)) {
        const end = Number(endWord);
        if (end > verse && end - verse <= MAX_RANGE) endVerse = end;
      }
      const key = `${pattern.abbrev}:${chapter}:${verse ?? ''}-${endVerse ?? ''}`;
      if (!seen.has(key)) {
        seen.add(key);
        found.push({ bookAbbrev: pattern.abbrev, chapter, verse, endVerse });
      }
      i += size + (verse === null ? 0 : 1) + (endVerse === null ? 0 : 2);
      break;
    }
  }
  return found;
}

/**
 * Versículos que a anotação já cita, no formato "Rm:8:28" (trechos viram um por versículo).
 * Citação só de capítulo ("Salmo 91") fica de fora: não diz qual versículo.
 */
export function citedVerseKeys(text: string, books: { abbrev: string; name: string }[]): string[] {
  const keys: string[] = [];
  for (const ref of findReferences(text, books)) {
    if (ref.verse === null) continue;
    for (let v = ref.verse; v <= (ref.endVerse ?? ref.verse); v += 1) keys.push(`${ref.bookAbbrev}:${ref.chapter}:${v}`);
  }
  return keys;
}
