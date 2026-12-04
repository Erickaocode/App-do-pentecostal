// Deixa o Node rodar os arquivos .ts do app nos testes: os imports do app não têm
// extensão ("./text"), então este gancho tenta "./text.ts" quando o arquivo não existe.
import { register } from 'node:module';

register(
  'data:text/javascript,' +
    encodeURIComponent(`
      export async function resolve(specifier, context, next) {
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
