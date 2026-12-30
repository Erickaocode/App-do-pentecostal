// Deixa o Node rodar os arquivos .ts do app nos testes: os imports do app não têm
// extensão ("./text"), então este gancho tenta "./text.ts" quando o arquivo não existe.
// O react-native não abre no Node: entra um de mentira, só com o que a lógica do app usa.
import { register } from 'node:module';

register(
  'data:text/javascript,' +
    encodeURIComponent(`
      const REACT_NATIVE = 'data:text/javascript,export const Platform = { OS: "web" };';
      export async function resolve(specifier, context, next) {
        if (specifier === 'react-native') return { url: REACT_NATIVE, shortCircuit: true };
        try {
          return await next(specifier, context);
        } catch (error) {
          if (!specifier.startsWith('.') || /\\.[cm]?[jt]s$/.test(specifier)) throw error;
          return next(specifier + '.ts', context);
        }
      }
    `),
  import.meta.url
);
