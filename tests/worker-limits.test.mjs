// Peças da ponte que não precisam de rede: chave do limite por aparelho.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { rateLimitKey } from '../ai-proxy/limits.js';

describe('chave do limite por aparelho', () => {
  test('IPv4 fica como está', () => {
    assert.equal(rateLimitKey('200.10.20.30'), '200.10.20.30');
  });

  test('IPv6: a faixa /64 inteira conta como um aparelho', () => {
    assert.equal(rateLimitKey('2804:14c:65a1:4001:aaaa:bbbb:cccc:1'), '2804:14c:65a1:4001::/64');
    assert.equal(rateLimitKey('2804:14c:65a1:4001::99'), '2804:14c:65a1:4001::/64');
    assert.equal(rateLimitKey('2804:14c::1'), '2804:14c:0:0::/64');
    assert.equal(rateLimitKey('2804:14C:65A1:4001::1'), '2804:14c:65a1:4001::/64');
  });

  test('sem endereço vira "anon"', () => {
    assert.equal(rateLimitKey(null), 'anon');
    assert.equal(rateLimitKey(''), 'anon');
  });
});
