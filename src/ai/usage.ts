import type { SQLiteDatabase } from 'expo-sqlite';
import type { PlanId } from '../context/PlanContext';
import { getSetting, setSetting } from '../db/userQueries';

/**
 * Sugestões de versículos pelo EKS AI na nuvem, por dia. O motor do próprio app é o
 * principal e não tem limite; a nuvem é um reforço. O Ollama (no PC da pessoa) não conta.
 */
export const CLOUD_SUGGESTIONS_PER_DAY: Record<PlanId, number> = {
  base: 0,
  premium: 6,
  pro: Infinity,
  vitalicio: Infinity,
};

const SETTING_KEY = 'cloudSuggestionsUsage';

/** Dia de hoje no aparelho (AAAA-MM-DD): o contador zera à meia-noite local. */
function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function usedToday(db: SQLiteDatabase): Promise<number> {
  const raw = await getSetting(db, SETTING_KEY).catch(() => null);
  try {
    const parsed = raw ? (JSON.parse(raw) as { day?: string; count?: number }) : null;
    return parsed?.day === today() ? parsed.count ?? 0 : 0;
  } catch {
    return 0;
  }
}

/** Ainda há sugestões na nuvem hoje para este plano? */
export async function canUseCloudSuggestion(db: SQLiteDatabase, plan: PlanId): Promise<boolean> {
  return (await usedToday(db)) < CLOUD_SUGGESTIONS_PER_DAY[plan];
}

/** Contagens em fila: duas sugestões ao mesmo tempo não podem ler o mesmo número. */
let queue: Promise<void> = Promise.resolve();

/** Conta uma sugestão feita pela nuvem (só as que deram certo). */
export function recordCloudSuggestion(db: SQLiteDatabase): Promise<void> {
  queue = queue.then(async () => {
    const count = (await usedToday(db)) + 1;
    await setSetting(db, SETTING_KEY, JSON.stringify({ day: today(), count })).catch(() => {});
  });
  return queue;
}
