import type { SQLiteDatabase } from 'expo-sqlite';

/** Chaves do aprendizado ("Sl:46:9") seguem o versículo para o número novo. */
export function shiftPsalm46Keys(raw: string): string {
  const data = JSON.parse(raw) as { verses?: Record<string, unknown> };
  if (!data.verses || typeof data.verses !== 'object') return raw;
  data.verses = Object.fromEntries(
    Object.entries(data.verses).map(([key, stats]) => {
      const verse = Number(/^Sl:46:(\d+)$/.exec(key)?.[1] ?? 0);
      return [verse >= 3 ? `Sl:46:${verse + 1}` : key, stats];
    })
  );
  return JSON.stringify(data);
}

/**
 * A Bíblia Livre do app trazia os versículos 2 e 3 do Salmo 46 grudados, e do 3 em diante o
 * número ficava um a menos. Com o texto corrigido, o que a pessoa salvou acompanha o versículo.
 * Precisa rodar uma vez só: quem chama controla isso pela versão do banco.
 */
export async function shiftPsalm46(db: SQLiteDatabase): Promise<void> {
  const where = "book_abbrev = 'Sl' AND chapter = 46";
  for (const table of ['highlights', 'favorites', 'notes']) {
    // Passa por números negativos: somar direto esbarraria no versículo seguinte (UNIQUE).
    await db.execAsync(`
      UPDATE ${table} SET verse = -(verse + 1) WHERE ${where} AND verse >= 3;
      UPDATE ${table} SET verse = -verse WHERE ${where} AND verse < 0;
    `);
  }
  // O grifo no 2 antigo pintava os dois textos: continua pintando os dois.
  await db.execAsync(`
    INSERT OR IGNORE INTO highlights (book_abbrev, chapter, verse, color, created_at)
    SELECT book_abbrev, chapter, 3, color, created_at FROM highlights WHERE ${where} AND verse = 2;
  `);

  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'mlFeedback'");
  if (!row?.value) return;
  let next: string;
  try {
    next = shiftPsalm46Keys(row.value);
  } catch {
    return; // registro estragado: o app já descarta ao ler
  }
  await db.runAsync("UPDATE settings SET value = ? WHERE key = 'mlFeedback'", next);
}
