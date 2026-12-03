import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useUserDb } from '../db/UserDbProvider';
import { getSetting, setSetting } from '../db/userQueries';

export type PlanId = 'base' | 'premium' | 'pro' | 'vitalicio';

/** Pro e Vitalício liberam os mesmos recursos; o Vitalício é pago uma vez só. */
export function hasProFeatures(plan: PlanId): boolean {
  return plan === 'pro' || plan === 'vitalicio';
}

/**
 * Edição Vitalício: build enviado só para convidados (EXPO_PUBLIC_EDITION=vitalicio).
 * Já abre no plano Vitalício e não deixa trocar. Não fica salvo no banco, então
 * instalar a versão pública por cima volta ao plano normal.
 */
export const IS_VITALICIO_EDITION = process.env.EXPO_PUBLIC_EDITION === 'vitalicio';

const SETTING_KEY = 'plan';

interface PlanContextValue {
  plan: PlanId;
  /** Por enquanto só o modo de teste troca o plano; a cobrança entra depois. */
  setPlan: (plan: PlanId) => void;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const db = useUserDb();
  const [plan, setPlanState] = useState<PlanId>(IS_VITALICIO_EDITION ? 'vitalicio' : 'base');

  useEffect(() => {
    if (IS_VITALICIO_EDITION) return;
    let cancelled = false;
    getSetting(db, SETTING_KEY)
      .then((value) => {
        if (!cancelled && (value === 'base' || value === 'premium' || value === 'pro' || value === 'vitalicio')) {
          setPlanState(value);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [db]);

  const setPlan = useCallback(
    (next: PlanId) => {
      if (IS_VITALICIO_EDITION) return;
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
