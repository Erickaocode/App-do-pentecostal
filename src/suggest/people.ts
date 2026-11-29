/**
 * Personagens bíblicos que, citados na anotação, trazem passagens-chave da história deles.
 *
 * `names` e `cues` são palavras já sem acento e em minúsculas. Nomes que também são comuns
 * hoje em dia (Davi, Pedro, Maria...) só contam se aparecer junto alguma `cue` da história,
 * senão "orei pelo meu amigo Pedro" sugeriria versículos sobre o apóstolo.
 */
export interface Person {
  name: string;
  names: string[];
  cues?: string[];
  verses: [book: string, chapter: number, verse: number][];
  /** Temas que a história puxa por engano ("filho pródigo" não é sobre criar filhos). */
  suppress?: string[];
}

export const people: Person[] = [
  {
    name: 'Davi',
    names: ['davi', 'golias'],
    cues: ['golias', 'gigante', 'saul', 'rei', 'salmo', 'salmos', 'ungido', 'pastor', 'funda', 'betsabe', 'filisteu'],
    verses: [['1Sm', 17, 45], ['1Sm', 16, 7], ['Sl', 23, 1], ['At', 13, 22]],
  },
  {
    name: 'Moisés',
    names: ['moises'],
    verses: [['Êx', 14, 14], ['Êx', 33, 14], ['Êx', 16, 4], ['Hb', 11, 24]],
  },
  {
    name: 'Abraão',
    names: ['abraao', 'abrao'],
    verses: [['Gn', 12, 2], ['Gn', 15, 6], ['Gn', 22, 8], ['Hb', 11, 8]],
  },
  {
    name: 'Elias',
    names: ['elias'],
    cues: ['profeta', 'baal', 'carmelo', 'fogo', 'corvos', 'viuva', 'jezabel', 'eliseu', 'caverna'],
    verses: [['1Rs', 18, 38], ['1Rs', 19, 12], ['Tg', 5, 17]],
  },
  {
    name: 'Noé',
    names: ['noe'],
    verses: [['Gn', 6, 8], ['Gn', 9, 13], ['Hb', 11, 7]],
  },
  {
    name: 'Jonas',
    names: ['jonas'],
    cues: ['peixe', 'baleia', 'ninive', 'profeta', 'fugiu', 'fugir'],
    verses: [['Jn', 2, 2], ['Jn', 2, 9], ['Jn', 4, 2]],
  },
  {
    name: 'Sansão',
    names: ['sansao'],
    verses: [['Jz', 16, 28], ['Jz', 13, 24]],
  },
  {
    name: 'Gideão',
    names: ['gideao'],
    verses: [['Jz', 6, 12], ['Jz', 6, 14], ['Jz', 7, 7]],
  },
  {
    name: 'Salomão',
    names: ['salomao'],
    verses: [['1Rs', 3, 9], ['Pv', 1, 7], ['Ec', 12, 13]],
  },
  {
    name: 'Jacó',
    names: ['jaco'],
    verses: [['Gn', 28, 15], ['Gn', 32, 26], ['Gn', 32, 28]],
  },
  {
    name: 'José do Egito',
    names: ['jose'],
    cues: ['egito', 'irmaos', 'farao', 'sonho', 'sonhos', 'tunica', 'potifar', 'cisterna', 'jaco'],
    verses: [['Gn', 50, 20], ['Gn', 39, 2], ['Gn', 41, 52]],
  },
  {
    name: 'Jó',
    names: ['jo'],
    cues: ['sofrimento', 'perdeu', 'perdas', 'amigos', 'paciencia', 'provacao', 'satanas', 'cinzas'],
    verses: [['Jó', 1, 21], ['Jó', 19, 25], ['Jó', 42, 10]],
  },
  {
    name: 'Josué',
    names: ['josue'],
    verses: [['Js', 1, 9], ['Js', 24, 15], ['Js', 6, 20]],
  },
  {
    name: 'Daniel',
    names: ['daniel'],
    cues: ['leoes', 'cova', 'babilonia', 'profeta', 'dario', 'nabucodonosor', 'rei', 'fornalha'],
    verses: [['Dn', 6, 22], ['Dn', 1, 8], ['Dn', 3, 17]],
  },
  {
    name: 'Pedro',
    names: ['pedro'],
    cues: ['jesus', 'negou', 'negar', 'apostolo', 'pescador', 'galo', 'aguas', 'mar', 'pentecostes', 'discipulo'],
    verses: [['Mt', 14, 31], ['Lc', 22, 62], ['Jo', 21, 17], ['Mt', 16, 18]],
  },
  {
    name: 'Paulo',
    names: ['paulo'],
    cues: ['apostolo', 'damasco', 'carta', 'cartas', 'epistola', 'prisao', 'preso', 'naufragio', 'saulo', 'silas'],
    verses: [['Fp', 3, 14], ['2Tm', 4, 7], ['At', 16, 25], ['2Co', 12, 9]],
  },
  {
    name: 'Maria, mãe de Jesus',
    names: ['maria'],
    cues: ['jesus', 'anjo', 'gabriel', 'virgem', 'mae de jesus', 'nazare', 'magnificat', 'manjedoura'],
    verses: [['Lc', 1, 38], ['Lc', 1, 46], ['Lc', 2, 19]],
  },
  {
    name: 'Ester',
    names: ['ester'],
    cues: ['rainha', 'hama', 'mardoqueu', 'assuero', 'jejum'],
    verses: [['Et', 4, 14], ['Et', 4, 16]],
  },
  {
    name: 'Rute',
    names: ['rute'],
    cues: ['noemi', 'boaz', 'moabita', 'sogra'],
    verses: [['Rt', 1, 16], ['Rt', 2, 12]],
  },
  {
    name: 'Samuel',
    names: ['samuel'],
    cues: ['eli', 'ana', 'profeta', 'ungiu', 'saul', 'templo', 'chamou', 'chamado'],
    verses: [['1Sm', 3, 10], ['1Sm', 16, 7], ['1Sm', 15, 22]],
  },
  {
    name: 'Zaqueu',
    names: ['zaqueu'],
    verses: [['Lc', 19, 8], ['Lc', 19, 10]],
  },
  {
    name: 'Lázaro',
    names: ['lazaro'],
    verses: [['Jo', 11, 25], ['Jo', 11, 35], ['Jo', 11, 43]],
  },
  {
    name: 'Neemias',
    names: ['neemias'],
    verses: [['Ne', 8, 10], ['Ne', 2, 20], ['Ne', 1, 11]],
  },
  {
    name: 'Nicodemos',
    names: ['nicodemos'],
    verses: [['Jo', 3, 3], ['Jo', 3, 16]],
  },
  {
    name: 'Estêvão',
    names: ['estevao'],
    verses: [['At', 7, 55], ['At', 7, 60]],
  },
  {
    name: 'Sadraque, Mesaque e Abede-Nego',
    names: ['sadraque', 'mesaque', 'abede', 'abednego'],
    verses: [['Dn', 3, 17], ['Dn', 3, 18], ['Is', 43, 2]],
  },
  {
    name: 'Isaque',
    names: ['isaque'],
    verses: [['Gn', 21, 2], ['Gn', 26, 12], ['Gn', 26, 22], ['Hb', 11, 20]],
  },
  {
    name: 'Ana, mãe de Samuel',
    names: ['ana'],
    cues: ['samuel', 'esteril', 'templo', 'penina', 'elcana', 'voto', 'silo', 'orava', 'orando', 'chorava'],
    verses: [['1Sm', 1, 27], ['1Sm', 1, 10], ['1Sm', 1, 20], ['1Sm', 2, 1]],
    suppress: ['Família e filhos'],
  },
  {
    name: 'A mulher samaritana',
    names: ['samaritana'],
    verses: [['Jo', 4, 14], ['Jo', 4, 24], ['Jo', 4, 29], ['Jo', 4, 39]],
    suppress: ['Casamento e relacionamento'],
  },
  {
    name: 'O filho pródigo',
    names: ['prodigo'],
    verses: [['Lc', 15, 20], ['Lc', 15, 18], ['Lc', 15, 24], ['Lc', 15, 32]],
    suppress: ['Família e filhos'],
  },
  {
    name: 'O bom samaritano',
    names: ['samaritano'],
    cues: ['bom samaritano', 'proximo', 'parabola', 'caido', 'levita', 'sacerdote', 'jerico'],
    verses: [['Lc', 10, 33], ['Lc', 10, 27], ['Lc', 10, 36], ['Lc', 10, 37]],
  },
  {
    name: 'Jeremias',
    names: ['jeremias'],
    cues: ['profeta', 'oleiro', 'barro', 'vaso', 'chorao', 'chamado', 'jovem', 'menino'],
    verses: [['Jr', 1, 5], ['Jr', 18, 6], ['Jr', 1, 7], ['Jr', 29, 11]],
  },
  {
    name: 'Isaías',
    names: ['isaias'],
    cues: ['profeta', 'serafim', 'serafins', 'brasa', 'visao', 'eis me', 'envia me', 'labios'],
    verses: [['Is', 6, 8], ['Is', 6, 5], ['Is', 6, 1], ['Is', 6, 7]],
  },
  {
    name: 'Ezequiel',
    names: ['ezequiel'],
    cues: ['ossos', 'vale', 'profeta', 'profetiza', 'sequidao', 'coracao de pedra'],
    verses: [['Ez', 37, 4], ['Ez', 37, 5], ['Ez', 37, 10], ['Ez', 36, 26]],
  },
  {
    name: 'Eliseu',
    names: ['eliseu'],
    cues: ['elias', 'porcao dobrada', 'profeta', 'manto', 'sunamita', 'naama', 'azeite', 'carros de fogo'],
    verses: [['2Rs', 2, 9], ['2Rs', 6, 16], ['2Rs', 6, 17], ['2Rs', 2, 14]],
  },
  {
    name: 'João Batista',
    names: ['batista'],
    cues: ['joao', 'deserto', 'jordao', 'gafanhoto', 'arrependei', 'precursor', 'batizou', 'cordeiro'],
    verses: [['Jo', 3, 30], ['Jo', 1, 29], ['Mt', 3, 2], ['Mt', 3, 11]],
  },
  {
    name: 'Tomé',
    names: ['tome'],
    cues: ['duvid', 'chagas', 'ver para crer', 'discipulo', 'apostolo', 'senhor meu', 'ressuscit'],
    verses: [['Jo', 20, 27], ['Jo', 20, 28], ['Jo', 20, 29], ['Jo', 14, 6]],
  },
  {
    name: 'Marta e Maria',
    names: ['marta'],
    verses: [['Lc', 10, 41], ['Lc', 10, 42], ['Lc', 10, 39], ['Jo', 11, 27]],
  },
  {
    name: 'Calebe',
    names: ['calebe'],
    verses: [['Nm', 14, 24], ['Js', 14, 12], ['Nm', 13, 30], ['Js', 14, 11]],
  },
  {
    name: 'Débora',
    names: ['debora'],
    cues: ['juiza', 'baraque', 'sisera', 'profetisa', 'juizes', 'israel', 'mulher de deus'],
    verses: [['Jz', 4, 14], ['Jz', 4, 4], ['Jz', 5, 31], ['Jz', 4, 9]],
  },
  {
    name: 'Raabe',
    names: ['raabe'],
    verses: [['Js', 2, 11], ['Hb', 11, 31], ['Js', 6, 25], ['Tg', 2, 25]],
  },
  {
    name: 'Bartimeu',
    names: ['bartimeu'],
    verses: [['Mc', 10, 47], ['Mc', 10, 52], ['Mc', 10, 51], ['Mc', 10, 49]],
  },
  {
    name: 'Timóteo',
    names: ['timoteo'],
    cues: ['jovem', 'discipulo', 'loide', 'eunice', 'avo', 'filho na fe', 'mocidade'],
    verses: [['1Tm', 4, 12], ['2Tm', 1, 5], ['2Tm', 2, 15], ['2Tm', 1, 6]],
  },
];
