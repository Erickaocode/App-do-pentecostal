/**
 * Chave do limite de pedidos por aparelho. No IPv6 cada casa recebe uma faixa /64 inteira:
 * trocar o fim do endereço escaparia do limite, então a faixa toda conta como um aparelho.
 */
export function rateLimitKey(ip) {
  if (!ip) return 'anon';
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = ip.includes('::') && tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
    : left;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
