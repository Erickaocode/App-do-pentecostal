/**
 * Código que muda quando o arquivo muda. No celular ele vem pronto; no navegador o arquivo é
 * só um endereço, e o código está no nome ("blivre.<código>.db").
 */
export function assetHash(asset: { hash: string | null; uri: string }): string | null {
  return asset.hash ?? /\.([0-9a-f]{32})\.\w+(?:[?#]|$)/.exec(asset.uri)?.[1] ?? null;
}
