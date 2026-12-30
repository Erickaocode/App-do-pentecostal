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

/**
 * O Holyrics roda num computador da rede local (igreja ou casa). A ponte do app só fala com
 * esses endereços: um script injetado não consegue usá-la para chamar sites da internet.
 * Nome sem ponto ("PC-IGREJA") ou terminado em .local/.lan/.home também é da rede local.
 */
function isLocalNetworkHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  if (host.startsWith('[')) {
    const ip6 = host.slice(1, -1);
    return ip6 === '::1' || /^f[cd][0-9a-f]{0,2}:/.test(ip6) || /^fe[89ab][0-9a-f]?:/.test(ip6);
  }
  const ip4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ip4) {
    const [a, b] = [Number(ip4[1]), Number(ip4[2])];
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      // Faixa de VPNs como o Tailscale.
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  return host === 'localhost' || !host.includes('.') || /\.(local|lan|home)$/.test(host);
}

/** Respostas da rede local passam de 10 MB? Corta: um servidor estranho não trava o app. */
const MAX_LOCAL_RESPONSE = 10 * 1024 * 1024;

/** Lê a resposta inteira. Se a conexão cai no meio, o "end" nunca vem: o erro avisa quem espera. */
function readLimited(req, res, resolve, reject) {
  let data = '';
  res.setEncoding('utf8');
  res.on('data', (chunk) => {
    data += chunk;
    if (data.length > MAX_LOCAL_RESPONSE) req.destroy(new Error('Resposta grande demais'));
  });
  res.on('error', reject);
  res.on('end', () => resolve({ status: res.statusCode || 0, body: data }));
}

module.exports = {
  readLimited,
  isLocalNetworkHost,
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
