export interface BibleVersion {
  id: string;
  /** Sigla curta mostrada no seletor (ex: "ACF"). */
  short: string;
  name: string;
  /** Nome do arquivo do banco no aparelho. */
  fileName: string;
  asset: number;
  /** Autores e licença do texto: as licenças abertas exigem mostrar isto no app. */
  credit: string;
}

/**
 * Versões da Bíblia que vão junto com o app. Todas usam as mesmas siglas de livro,
 * então grifos, favoritos e anotações valem em qualquer versão.
 */
export const bibleVersions: BibleVersion[] = [
  {
    id: 'blivre',
    short: 'BLIVRE',
    name: 'Bíblia Livre',
    fileName: 'blivre.db',
    asset: require('../../assets/bible/blivre.db'),
    credit:
      'Bíblia Livre © Diego Santos, Mario Sérgio e Marco Teles. Licença CC BY 3.0 BR: creativecommons.org/licenses/by/3.0/br',
  },
  {
    id: 'onbv',
    short: 'ONBV',
    name: 'Biblica® Open Nova Bíblia Viva',
    fileName: 'onbv.db',
    asset: require('../../assets/bible/onbv.db'),
    credit:
      'Biblica® Open Nova Bíblia Viva™ © 2007, 2010 Biblica, Inc. “Biblica” é uma marca registrada de Biblica, Inc. Usado com permissão. Licença CC BY-SA 4.0: creativecommons.org/licenses/by-sa/4.0. Aqui sem as notas de rodapé e os títulos de seção; o original é grátis em www.biblica.com e open.bible.',
  },
];

export const defaultBibleVersion = bibleVersions[0];

export function findBibleVersion(id: string | null): BibleVersion | undefined {
  return bibleVersions.find((v) => v.id === id);
}
