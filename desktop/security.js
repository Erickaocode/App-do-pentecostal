// Regras de segurança do app do computador, separadas do main.js para poderem ser testadas
// sem abrir o Electron (npm test, na pasta app).
const path = require('path');

/** Só abre no navegador endereços web e e-mail; nunca file:, ms-msdt: e afins. */
function isSafeExternalUrl(url) {
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

/** A janela principal só pode mostrar o próprio app (servidor local nesta porta). */
function isAppUrl(url, port) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1' && parsed.port === String(port);
  } catch {
    return false;
  }
}

/**
 * Caminho do arquivo pedido ao servidor local, sempre dentro da pasta do app.
 * Devolve null para endereços malformados ou que tentem sair da pasta.
 */
function resolveStaticPath(root, requestUrl) {
  let requestPath;
  try {
    requestPath = decodeURIComponent(String(requestUrl || '/').split('?')[0]);
  } catch {
    return null;
  }
  if (requestPath.includes('\0')) return null;
  const resolvedRoot = path.resolve(root);
  const filePath = path.resolve(resolvedRoot, '.' + requestPath);
  // Compara com a barra no fim: "webapp2" começa com "webapp", mas é outra pasta.
  if (filePath !== resolvedRoot && !filePath.startsWith(resolvedRoot + path.sep)) return null;
  return filePath;
}

module.exports = { isSafeExternalUrl, isAppUrl, resolveStaticPath };
