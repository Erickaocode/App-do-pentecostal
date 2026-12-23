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

/** Permissões que o app usa (copiar texto, avisos, tela cheia). Câmera, microfone etc. nunca. */
const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write', 'notifications', 'fullscreen']);

/** Só a página do próprio app recebe permissão, e só das que ele usa. */
function isAllowedPermission(permission, requestingUrl, port) {
  return ALLOWED_PERMISSIONS.has(permission) && isAppUrl(requestingUrl, port);
}

// Pontes para a rede local: só os caminhos que o app usa. Mesmo que a janela fosse
// invadida, ela não alcança outras rotas (ex.: /api/delete do Ollama apaga modelos).
const OLLAMA_PATHS = new Set(['/api/chat', '/api/tags']);

function isAllowedOllamaPath(pathname) {
  return OLLAMA_PATHS.has(pathname);
}

/** Holyrics: /api/{Ação}, com a ação só em letras (ex.: /api/GetCurrentPresentation). */
function isAllowedHolyricsPath(pathname) {
  return /^\/api\/[A-Za-z]{1,64}$/.test(pathname);
}

/**
 * Política de conteúdo das páginas do app. O build web usa scripts inline e eval, então
 * script-src fica livre; o resto bloqueia o que o app nunca usa: plugins, <base> de fora,
 * envio de formulários e o app dentro de moldura de outro site.
 */
const CONTENT_SECURITY_POLICY = [
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * Porta fixa do servidor local. As anotações ficam guardadas no navegador do app, separadas
 * por endereço (e a porta faz parte do endereço): com porta aleatória, cada vez que o app abria
 * era um armazenamento novo e vazio.
 */
const APP_PORT = 47815;

/** Sobe o servidor na porta fixa; se ela estiver ocupada, numa porta livre (e avisa). */
function listenPreferred(server, port = APP_PORT, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const onListening = () => {
      server.off('error', onError);
      resolve({ port: server.address().port, fallback: false });
    };
    const onError = (error) => {
      // Sem isso, o aviso da 1ª tentativa dispararia também na 2ª, com fallback: false.
      server.off('listening', onListening);
      if (error.code !== 'EADDRINUSE') return reject(error);
      server.once('error', reject);
      server.listen(0, host, () => {
        server.off('error', reject);
        resolve({ port: server.address().port, fallback: true });
      });
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

module.exports = {
  APP_PORT,
  listenPreferred,
  CONTENT_SECURITY_POLICY,
  isSafeExternalUrl,
  isAppUrl,
  resolveStaticPath,
  isAllowedPermission,
  isAllowedOllamaPath,
  isAllowedHolyricsPath,
};
