/**
 * Limpa o HTML de uma anotação antes de ele entrar no editor: fica só a formatação que o
 * editor sabe fazer (negrito, títulos, listas, tabelas, cores...). Sai tudo que poderia
 * rodar código: <script>, <iframe>, <img onerror>, links "javascript:" etc.
 * Usa o DOM do navegador; só pode ser chamado dentro do editor ('use dom').
 */

/** Elementos removidos com tudo que tiverem dentro. */
const DROP_WITH_CONTENT = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'FRAME', 'FRAMESET', 'OBJECT', 'EMBED', 'APPLET', 'LINK', 'META',
  'BASE', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'OPTION', 'SVG', 'MATH', 'IMG', 'VIDEO',
  'AUDIO', 'SOURCE', 'TRACK', 'CANVAS', 'TEMPLATE', 'NOSCRIPT', 'PORTAL', 'DIALOG',
]);

/** Elementos que o editor usa; os demais viram só o texto deles. */
const ALLOWED_TAGS = new Set([
  'DIV', 'P', 'BR', 'SPAN', 'FONT', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'SUB',
  'SUP', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'HR',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH',
]);

/** Atributos que a formatação usa (cor, classes de lista, células mescladas). */
const ALLOWED_ATTRS = new Set(['style', 'class', 'color', 'colspan', 'rowspan']);

/**
 * CSS que poderia buscar algo de fora ou rodar código em navegadores antigos.
 * A barra invertida também sai: com ela dá para escrever "u\72l(" e enganar o filtro.
 * Posição fixa ou absoluta também: daria para cobrir a tela e imitar botões do app.
 */
const UNSAFE_STYLE =
  /url\s*\(|image-set\s*\(|image\s*\(|cross-fade\s*\(|src\s*\(|expression\s*\(|javascript:|@import|behavior\s*:|\\|position\s*:\s*(fixed|absolute|sticky)/i;

export function isUnsafeStyle(style: string): boolean {
  // "position:/**/fixed" vale como "position:fixed" para o navegador: tira os comentários antes.
  return UNSAFE_STYLE.test(style.replace(/\/\*[\s\S]*?(\*\/|$)/g, ''));
}

/** Classes que o editor usa nas listas. As classes do app (React Native Web) imitariam a tela. */
const EDITOR_CLASSES = new Set(['checklist', 'checked', 'dashed']);

export function cleanClassList(value: string): string {
  return value
    .split(/\s+/)
    .filter((name) => EDITOR_CLASSES.has(name))
    .join(' ');
}

function cleanElement(el: Element): void {
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    if (!ALLOWED_ATTRS.has(name) || (name === 'style' && isUnsafeStyle(attr.value))) {
      el.removeAttribute(attr.name);
    } else if (name === 'class') {
      const kept = cleanClassList(attr.value);
      if (kept) el.setAttribute('class', kept);
      else el.removeAttribute('class');
    }
  }
}

function cleanChildren(parent: Node): void {
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === 8 /* comentário */) {
      node.remove();
      continue;
    }
    if (node.nodeType !== 1 /* elemento */) continue;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (DROP_WITH_CONTENT.has(tag)) {
      el.remove();
      continue;
    }
    cleanChildren(el);
    if (ALLOWED_TAGS.has(tag)) {
      cleanElement(el);
    } else {
      // Ex.: <a href="javascript:..."> vira só o texto do link.
      el.replaceWith(...Array.from(el.childNodes));
    }
  }
}

export function sanitizeNoteHtml(html: string): string {
  if (!html) return '';
  // <template> monta o HTML sem rodar scripts nem carregar imagens.
  const template = document.createElement('template');
  template.innerHTML = html;
  cleanChildren(template.content);
  return template.innerHTML;
}
