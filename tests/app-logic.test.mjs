// Testes da lógica do app que não depende de tela: formato das anotações, leitura de
// referências bíblicas e datas da sequência de dias.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { escapeHtml, isHtml, noteToPlainText, plainToHtml, toNoteHtml } from '../src/utils/noteFormat.ts';
import { citedVerseKeys, findReferences } from '../src/suggest/references.ts';
import { addDaysToKey, computeStreak, dayNumber } from '../src/utils/dates.ts';
import { insightsHtmlParts, insightsPrompt, parseInsights } from '../src/ai/bookInsights.ts';
import { cleanClassList, isUnsafeStyle } from '../src/utils/sanitizeNoteHtml.ts';

// Livros de verdade, do mesmo banco que vai no app.
const bible = new DatabaseSync(fileURLToPath(new URL('../assets/bible/blivre.db', import.meta.url)), { readOnly: true });
const books = bible.prepare('SELECT abbrev, name FROM books ORDER BY book_order').all().map((b) => ({ ...b }));

describe('formato das anotações', () => {
  test('escapeHtml neutraliza marcação', () => {
    assert.equal(escapeHtml('<img src=x onerror="alert(1)">&'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;');
  });

  test('texto puro vira HTML sem deixar passar tags', () => {
    assert.equal(plainToHtml('Oração\n\n<script>x</script>'), '<div>Oração</div><div><br></div><div>&lt;script&gt;x&lt;/script&gt;</div>');
  });

  test('anotação antiga em texto puro é convertida ao abrir', () => {
    assert.equal(isHtml('Só um texto'), false);
    assert.equal(toNoteHtml('Linha 1\nLinha 2'), '<div>Linha 1</div><div>Linha 2</div>');
  });

  test('todas as marcas que o editor faz contam como HTML', () => {
    for (const html of ['Texto<hr>mais', 'Texto<code>x</code>', 'H<sub>2</sub>O', 'x<sup>2</sup>', '<del>não</del>', 'a<tr><td>1</td></tr>']) {
      assert.equal(isHtml(html), true, html);
    }
    assert.equal(noteToPlainText('Texto<hr>mais').includes('<hr>'), false);
  });

  test('anotação em HTML continua igual', () => {
    const html = '<div><b>Fé</b></div><ul><li>um</li></ul>';
    assert.equal(isHtml(html), true);
    assert.equal(toNoteHtml(html), html);
  });

  test('entidade numérica fora do Unicode não quebra o texto puro', () => {
    assert.equal(noteToPlainText('<div>a &#9999999; b &#x110000; &#65;</div>'), 'a &#9999999; b &#x110000; A');
  });

  test('entidade desconhecida fica como está', () => {
    assert.equal(noteToPlainText('<div>a &constructor; b &xyz;</div>'), 'a &constructor; b &xyz;');
  });

  test('texto puro de uma anotação HTML (para busca e lista)', () => {
    const plain = noteToPlainText('<h2>Tema</h2><div>Deus &amp; fé&nbsp;sempre</div><ul><li>um</li><li>dois</li></ul>');
    assert.match(plain, /Tema/);
    assert.match(plain, /Deus & fé sempre/);
    assert.match(plain, /um\s+dois/);
    assert.doesNotMatch(plain, /<|&amp;/);
  });
});

describe('referências bíblicas no texto', () => {
  const refs = (text) => findReferences(text, books).map((r) => `${r.bookAbbrev} ${r.chapter}:${r.verse ?? ''}`);

  test('nome completo com capítulo e versículo', () => {
    assert.deepEqual(refs('Leia João 3:16 hoje'), ['Jo 3:16']);
  });

  test('sigla com número na frente e espaço', () => {
    assert.deepEqual(refs('O amor em 1 Co 13:4-7'), ['1Co 13:4']);
  });

  test('vírgula no lugar dos dois-pontos', () => {
    assert.deepEqual(refs('Jo 3,16'), ['Jo 3:16']);
  });

  test('Jó (com acento) não se confunde com João (Jo)', () => {
    assert.deepEqual(refs('Jó 1:21'), ['Jó 1:21']);
    assert.deepEqual(refs('jo 1:1'), ['Jo 1:1']);
    // Texto colado do Mac ou de um PDF traz o acento separado da letra.
    assert.deepEqual(refs('Jó 1:21'.normalize('NFD')), ['Jó 1:21']);
  });

  test('nome completo aceita só o capítulo; sigla sozinha não', () => {
    assert.deepEqual(refs('Salmo 23'), ['Sl 23:']);
    assert.deepEqual(refs('Gn 1'), []);
  });

  test('várias referências, sem repetir', () => {
    assert.deepEqual(refs('Romanos 8:28 e Romanos 8:28 e Efésios 2:8'), ['Rm 8:28', 'Ef 2:8']);
  });

  test('texto comum não vira referência', () => {
    assert.deepEqual(refs('João foi ao mercado com Lucas'), []);
  });

  test('número colado no nome do livro', () => {
    assert.deepEqual(refs('1Coríntios 13:4 e 1Samuel 17:45'), ['1Co 13:4', '1Sm 17:45']);
  });

  test('número romano antes do livro', () => {
    assert.deepEqual(refs('II Crônicas 7:14'), ['2Cr 7:14']);
    assert.deepEqual(refs('I Pedro 5:7 e III João 1:2'), ['1Pe 5:7', '3Jo 1:2']);
    assert.deepEqual(refs('ii Cr 7:14'), ['2Cr 7:14']);
  });

  test('chaves dos versículos já citados, com trechos abertos', () => {
    assert.deepEqual(citedVerseKeys('Leia Rm 8:28 e Sl 23:1-3. Salmo 91', books), ['Rm:8:28', 'Sl:23:1', 'Sl:23:2', 'Sl:23:3']);
  });

  test('versículo zero não existe', () => {
    assert.deepEqual(refs('Jo 3:0'), []);
    assert.deepEqual(refs('João 3:0'), []);
  });

  const ranges = (text) =>
    findReferences(text, books).map((r) => `${r.bookAbbrev} ${r.chapter}:${r.verse ?? ''}-${r.endVerse ?? ''}`);

  test('trecho de versículos, com traço ou "a"', () => {
    assert.deepEqual(ranges('Romanos 2: 1-4'), ['Rm 2:1-4']);
    assert.deepEqual(ranges('Rm 2:1 – 4 e Jo 3:16'), ['Rm 2:1-4', 'Jo 3:16-']);
    assert.deepEqual(ranges('Salmos 23:1 a 6'), ['Sl 23:1-6']);
  });

  test('trecho ao contrário ou grande demais vale só o primeiro versículo', () => {
    assert.deepEqual(ranges('Rm 2:4-1'), ['Rm 2:4-']);
    assert.deepEqual(ranges('Sl 119:1-176'), ['Sl 119:1-']);
  });
});

describe('datas da sequência de dias', () => {
  test('somar dias atravessa mês e ano', () => {
    assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
    assert.equal(addDaysToKey('2026-03-01', -1), '2026-02-28');
  });

  test('sequência conta dias seguidos até hoje', () => {
    assert.equal(computeStreak(['2026-12-02', '2026-12-03', '2026-12-04'], '2026-12-04'), 3);
    assert.equal(computeStreak(['2026-12-01', '2026-12-03', '2026-12-04'], '2026-12-04'), 2);
    assert.equal(computeStreak([], '2026-12-04'), 0);
  });

  test('número do dia avança um por dia (versículo do dia muda à meia-noite)', () => {
    assert.equal(dayNumber('2026-12-05') - dayNumber('2026-12-04'), 1);
    assert.equal(dayNumber('2027-01-01') - dayNumber('2026-12-31'), 1);
  });
});

describe('observações do livro', () => {
  const json = (o) => JSON.stringify(o);

  test('ponto quebrado (1.5) não some nem toma o lugar de outro', () => {
    const raw = JSON.stringify({ sobre_o_livro: 'Livro', observacoes: [{ ponto: 1.5, observacao: 'meio' }, { ponto: 2, observacao: 'dois' }] });
    assert.deepEqual(parseInsights(raw, 2).points, ['meio', 'dois']);
  });

  test('lê o resumo e uma observação por ponto', () => {
    const r = parseInsights(json({
      sobre_o_livro: 'Livro de esboços.',
      trata_do_tema: true,
      observacoes: [{ ponto: 1, observacao: 'A (p. 2)' }, { ponto: 2, observacao: 'B' }, { ponto: 3, observacao: 'C' }],
    }), 3);
    assert.deepEqual(r, { about: 'Livro de esboços.', covered: true, points: ['A (p. 2)', 'B', 'C'] });
  });

  test('acha o JSON no meio do texto', () => {
    const r = parseInsights('Claro! ```json\n' + json({ sobre_o_livro: 'X', observacoes: [] }) + '\n```', 2);
    assert.deepEqual(r, { about: 'X', covered: true, points: ['', ''] });
  });

  test('alinha pelo número do ponto e completa os que faltam', () => {
    const r = parseInsights(json({ sobre_o_livro: 'X', observacoes: [{ ponto: 3, observacao: 'C' }, { ponto: 1, observacao: 'A' }] }), 3);
    assert.deepEqual(r.points, ['A', '', 'C']);
  });

  test('sem número, segue a ordem e ignora pontos a mais', () => {
    const r = parseInsights(json({ sobre_o_livro: 'X', observacoes: ['A', { observacao: 'B' }, 'C'] }), 2);
    assert.deepEqual(r.points, ['A', 'B']);
  });

  test('livro que não trata do tema', () => {
    const r = parseInsights(json({ sobre_o_livro: 'X', trata_do_tema: false, observacoes: [] }), 1);
    assert.equal(r.covered, false);
  });

  test('resposta sem JSON ou sem resumo é descartada', () => {
    assert.equal(parseInsights('não consegui ler', 3), null);
    assert.equal(parseInsights(json({ observacoes: ['A'] }), 1), null);
  });

  test('o pedido leva o tema e os pontos', () => {
    const prompt = insightsPrompt('Fé', [{ title: 'Crer', explanation: 'Confiar' }]);
    assert.match(prompt, /"Fé"/);
    assert.match(prompt, /1\. Crer/);
    assert.match(prompt, /sobre_o_livro/);
  });

  test('HTML das observações sai escapado', () => {
    const parts = insightsHtmlParts({ about: '<b>x</b>', covered: true, points: ['<script>1</script>'] });
    assert.equal(parts.about, '<h2>Sobre o livro</h2><div>&lt;b&gt;x&lt;/b&gt;</div>');
    assert.equal(parts.point(0), '<blockquote><b>Do livro:</b> &lt;script&gt;1&lt;/script&gt;</blockquote>');
    assert.equal(parts.point(5), '');
  });

  test('sem cobertura, os pontos ficam sem quadro', () => {
    const parts = insightsHtmlParts({ about: 'X', covered: false, points: ['A'] });
    assert.equal(parts.point(0), '');
    assert.match(parts.about, /não trata desse tema/);
  });
});

describe('estilo das anotações', () => {
  test('cores e fontes do editor passam', () => {
    assert.equal(isUnsafeStyle('color: rgb(200, 0, 0); background-color: #fde68a'), false);
    assert.equal(isUnsafeStyle('font-family: "Times New Roman"; font-size: 18px'), false);
  });

  test('posição fixa ou absoluta não passa (cobriria a tela)', () => {
    assert.equal(isUnsafeStyle('position: fixed; inset: 0; z-index: 99'), true);
    assert.equal(isUnsafeStyle('POSITION:absolute'), true);
    assert.equal(isUnsafeStyle('position: relative'), false);
  });

  test('comentário de CSS não esconde a posição fixa', () => {
    assert.equal(isUnsafeStyle('position:/**/fixed;inset:0;z-index:99'), true);
    assert.equal(isUnsafeStyle('position/* x */:\n fixed'), true);
  });

  test('classes: só as do próprio editor (as do app imitariam a tela)', () => {
    assert.equal(cleanClassList('checklist'), 'checklist');
    assert.equal(cleanClassList('checked  css-175oi2r r-position-u8s1d'), 'checked');
    assert.equal(cleanClassList('r-position-u8s1d'), '');
    assert.equal(cleanClassList('DASHED'), '');
  });

  test('imagens de fora não passam, nem disfarçadas', () => {
    assert.equal(isUnsafeStyle('background: url(https://x.com/a.png)'), true);
    assert.equal(isUnsafeStyle('background: u\\72l(https://x.com/a.png)'), true);
    assert.equal(isUnsafeStyle('background-image: image-set("https://x.com/a.png" 1x)'), true);
    assert.equal(isUnsafeStyle('background-image: -webkit-image-set("a.png" 1x)'), true);
  });
});
