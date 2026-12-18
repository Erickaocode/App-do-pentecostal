// Cliente do Holyrics (telão da igreja). A rede é simulada: nada sai do computador.
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import {
  holyricsRequest,
  HolyricsError,
  isValidAddress,
  normalizeHost,
  portFromHost,
} from '../src/holyrics/client.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function answer(body, status = 200) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };
  return calls;
}

const config = { host: '192.168.0.10', port: '8091', token: 'abc' };

describe('endereço do Holyrics', () => {
  test('aceita o IP de vários jeitos', () => {
    assert.equal(normalizeHost(' http://192.168.0.10:8091/api '), '192.168.0.10');
    assert.equal(portFromHost('192.168.0.10:9000'), '9000');
    assert.equal(portFromHost('192.168.0.10'), null);
  });

  test('valida IP e porta', () => {
    assert.equal(isValidAddress('192.168.0.10', '8091'), true);
    assert.equal(isValidAddress('pc-da-igreja', '80'), true);
    assert.equal(isValidAddress('192.168.0.10', 'abc'), false);
    assert.equal(isValidAddress('192.168.0.10', '70000'), false);
    assert.equal(isValidAddress('evil.com/x?', '80'), false);
    assert.equal(isValidAddress('user@pc', '80'), false);
  });

  test('endereço inválido não chega a chamar a rede', async () => {
    const calls = answer({ status: 'ok' });
    await assert.rejects(holyricsRequest({ ...config, port: 'x' }, 'GetCPInfo'), HolyricsError);
    assert.equal(calls.length, 0);
  });
});

describe('respostas do Holyrics', () => {
  test('o token vai escapado na URL', async () => {
    const calls = answer({ status: 'ok', data: 1 });
    await holyricsRequest({ ...config, token: 'a&b=c' }, 'GetCPInfo');
    assert.match(calls[0], /token=a%26b%3Dc$/);
  });

  test('resposta boa devolve os dados', async () => {
    answer({ status: 'ok', data: { x: 1 } });
    assert.deepEqual(await holyricsRequest(config, 'GetCPInfo'), { x: 1 });
  });

  test('erro em objeto não vira [object Object]', async () => {
    answer({ status: 'error', error: { code: 5 } });
    await assert.rejects(holyricsRequest(config, 'GetCPInfo'), (e) => !/object Object/.test(e.message));
  });

  test('token errado tem mensagem própria', async () => {
    answer({ status: 'error', error: 'invalid token' });
    await assert.rejects(holyricsRequest(config, 'GetCPInfo'), /Token inválido/);
  });

  test('resposta que não é JSON avisa', async () => {
    answer('<html>', 200);
    await assert.rejects(holyricsRequest(config, 'GetCPInfo'), /inesperado/);
  });
});
