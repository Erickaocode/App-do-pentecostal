import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useUserDb } from '../db/UserDbProvider';
import { getSetting, setSetting } from '../db/userQueries';

export type PlanId = 'base' | 'premium' | 'pro' | 'vitalicio';

/** Pro e Vitalício liberam os mesmos recursos; o Vitalício é pago uma vez só. */
export function hasProFeatures(plan: PlanId): boolean {
  return plan === 'pro' || plan === 'vitalicio';
}

const SETTING_KEY = 'plan';

interface PlanContextValue {
  plan: PlanId;
  /** Por enquanto só o modo de teste troca o plano; a cobrança entra depois. */
  setPlan: (plan: PlanId) => void;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const db = useUserDb();
  const [plan, setPlanState] = useState<PlanId>('base');

  useEffect(() => {
    let cancelled = false;
    getSetting(db, SETTING_KEY).then((value) => {
      if (!cancelled && (value === 'base' || value === 'premium' || value === 'pro' || value === 'vitalicio')) {
        setPlanState(value);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [db]);

  const setPlan = useCallback(
    (next: PlanId) => {
      setPlanState(next);
      setSetting(db, SETTING_KEY, next).catch(() => {});
    },
    [db]
  );

  const value = useMemo(() => ({ plan, setPlan }), [plan, setPlan]);
  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error('usePlan precisa estar dentro de PlanProvider');
  return ctx;
}
