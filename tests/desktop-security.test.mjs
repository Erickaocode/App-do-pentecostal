import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const {
  CONTENT_SECURITY_POLICY,
  isSafeExternalUrl,
  isAppUrl,
  resolveStaticPath,
  isAllowedPermission,
  isAllowedOllamaPath,
  isAllowedHolyricsPath,
} = require('../desktop/security.js');

test('links externos: só web e e-mail', () => {
  assert.equal(isSafeExternalUrl('https://github.com/x'), true);
  assert.equal(isSafeExternalUrl('http://exemplo.com'), true);
  assert.equal(isSafeExternalUrl('mailto:contato@exemplo.com'), true);
  for (const url of [
    'file:///C:/Windows/System32/calc.exe',
    'ms-msdt:/id PCWDiagnostic',
    'javascript:alert(1)',
    'smb://servidor/pasta',
    'não é endereço',
    '',
  ]) {
    assert.equal(isSafeExternalUrl(url), false, url);
  }
});

test('janela principal: só o servidor local do app', () => {
  assert.equal(isAppUrl('http://127.0.0.1:5123/', 5123), true);
  assert.equal(isAppUrl('http://127.0.0.1:5123/anotacoes?x=1', 5123), true);
  assert.equal(isAppUrl('http://127.0.0.1:9999/', 5123), false);
  assert.equal(isAppUrl('https://127.0.0.1:5123/', 5123), false);
  assert.equal(isAppUrl('http://localhost:5123/', 5123), false);
  assert.equal(isAppUrl('http://127.0.0.1.evil.com:5123/', 5123), false);
  assert.equal(isAppUrl('https://site-malicioso.com/', 5123), false);
  assert.equal(isAppUrl('', 5123), false);
});

test('servidor local: arquivos só de dentro da pasta do app', () => {
  const root = path.resolve('webapp');
  assert.equal(resolveStaticPath(root, '/'), root);
  assert.equal(resolveStaticPath(root, '/index.html?v=2'), path.join(root, 'index.html'));
  assert.equal(resolveStaticPath(root, '/_expo/a%20b.js'), path.join(root, '_expo', 'a b.js'));
  // Tentativas de sair da pasta.
  assert.equal(resolveStaticPath(root, '/../segredo.txt'), null);
  assert.equal(resolveStaticPath(root, '/%2e%2e/segredo.txt'), null);
  assert.equal(resolveStaticPath(root, '/../webapp2/x.js'), null);
  assert.equal(resolveStaticPath(root, '/..%5c..%5cWindows%5cwin.ini'), null);
  // Endereço malformado não derruba o servidor.
  assert.equal(resolveStaticPath(root, '/%E0%A4%A'), null);
  assert.equal(resolveStaticPath(root, '/a%00.js'), null);
});

test('permissões: só as do app e só para o app', () => {
  assert.equal(isAllowedPermission('clipboard-sanitized-write', 'http://127.0.0.1:5000/', 5000), true);
  assert.equal(isAllowedPermission('notifications', 'http://127.0.0.1:5000', 5000), true);
  assert.equal(isAllowedPermission('media', 'http://127.0.0.1:5000/', 5000), false);
  assert.equal(isAllowedPermission('geolocation', 'http://127.0.0.1:5000/', 5000), false);
  assert.equal(isAllowedPermission('notifications', 'https://site-qualquer.com/', 5000), false);
  assert.equal(isAllowedPermission('notifications', 'http://127.0.0.1:6000/', 5000), false);
});

test('ponte do Ollama: só conversar e listar modelos', () => {
  assert.equal(isAllowedOllamaPath('/api/chat'), true);
  assert.equal(isAllowedOllamaPath('/api/tags'), true);
  assert.equal(isAllowedOllamaPath('/api/delete'), false);
  assert.equal(isAllowedOllamaPath('/api/pull'), false);
  assert.equal(isAllowedOllamaPath('/api/chat/../delete'), false);
});

test('ponte do Holyrics: só /api/{Ação}', () => {
  assert.equal(isAllowedHolyricsPath('/api/GetCurrentPresentation'), true);
  assert.equal(isAllowedHolyricsPath('/api/x/y'), false);
  assert.equal(isAllowedHolyricsPath('/admin'), false);
  assert.equal(isAllowedHolyricsPath('/api/'), false);
});

test('política de conteúdo bloqueia plugins, formulários e moldura', () => {
  assert.match(CONTENT_SECURITY_POLICY, /object-src 'none'/);
  assert.match(CONTENT_SECURITY_POLICY, /form-action 'none'/);
  assert.match(CONTENT_SECURITY_POLICY, /frame-ancestors 'none'/);
  assert.match(CONTENT_SECURITY_POLICY, /base-uri 'self'/);
});

test('servidor local: sempre a mesma porta (os dados do app ficam presos à porta)', async () => {
  const http = require('node:http');
  const { APP_PORT, listenPreferred } = require('../desktop/security.js');
  assert.equal(typeof APP_PORT, 'number');

  // Porta livre: usa a porta fixa.
  const livre = http.createServer();
  const portaLivre = await new Promise((r) => {
    const s = http.createServer().listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
  const a = await listenPreferred(livre, portaLivre);
  assert.deepEqual(a, { port: portaLivre, fallback: false });

  // Porta ocupada: sobe em outra porta e avisa, em vez de não abrir.
  const outro = http.createServer();
  const b = await listenPreferred(outro, portaLivre);
  assert.equal(b.fallback, true);
  assert.notEqual(b.port, portaLivre);
  await Promise.all([livre, outro].map((s) => new Promise((r) => s.close(r))));
});

test('Holyrics: só endereços da rede local', () => {
  const { isLocalNetworkHost } = require('../desktop/security.js');
  for (const host of ['192.168.0.10', '10.0.0.5', '172.20.1.1', '127.0.0.1', 'localhost', '100.101.1.2', 'PC-IGREJA', 'holyrics.local', '[::1]', '[fe80::1]', '[fd12::5]']) {
    assert.equal(isLocalNetworkHost(host), true, host);
  }
  for (const host of ['8.8.8.8', '172.32.0.1', 'site-malicioso.com', '192.169.0.1', 'evil.local.com', '[2804::1]', '']) {
    assert.equal(isLocalNetworkHost(host), false, host);
  }
});

test('conexão que cai no meio da resposta vira erro, não espera para sempre', async () => {
  const { readLimited } = require('../desktop/security.js');
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Length': 1000 });
    res.write('começo');
    setTimeout(() => res.socket.end(), 20);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const answer = new Promise((resolve, reject) => {
      const req = http.get({ port: server.address().port, host: '127.0.0.1' }, (res) => readLimited(req, res, resolve, reject));
      req.on('error', reject);
      setTimeout(() => resolve('travou'), 1000).unref();
    });
    await assert.rejects(answer);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
