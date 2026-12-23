import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BillingError, checkLicense, type StoredLicense } from '../billing/client';
import { effectivePlan, LICENSE_KEY, parseStoredLicense, setActiveLicenseCode } from '../billing/license';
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

/** Plano escolhido no modo de teste (só vale na versão de desenvolvimento). */
const TEST_PLAN_KEY = 'plan';
const PLAN_IDS: PlanId[] = ['base', 'premium', 'pro', 'vitalicio'];

interface PlanContextValue {
  plan: PlanId;
  /** Assinatura paga deste aparelho (null = nenhuma). */
  license: StoredLicense | null;
  /** Só o modo de teste (versão de desenvolvimento) troca o plano sem pagar. */
  setPlan: (plan: PlanId) => void;
  /** Guarda a licença recebida depois do pagamento. */
  saveLicense: (license: StoredLicense) => void;
  /**
   * Ativa um código (ex.: comprado em outro aparelho). Devolve a licença, ou null se o código
   * não existe ou venceu; sem internet, lança BillingError.
   */
  activate: (code: string) => Promise<StoredLicense | null>;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const db = useUserDb();
  const [license, setLicense] = useState<StoredLicense | null>(null);
  const [testPlan, setTestPlan] = useState<PlanId>('base');
  /** A pessoa já mexeu antes de o banco responder: o que veio do banco não pode sobrescrever. */
  const touched = useRef(false);

  const keepLicense = useCallback(
    (next: StoredLicense | null) => {
      touched.current = true;
      setLicense(next);
      setActiveLicenseCode(next?.code ?? null);
      setSetting(db, LICENSE_KEY, next ? JSON.stringify(next) : '').catch(() => {});
    },
    [db]
  );

  useEffect(() => {
    // A edição Vitalício também carrega a licença: o código do convidado vai nos pedidos à
    // ponte (quando ela passar a exigir licença), mesmo com o plano já liberado no aparelho.
    let cancelled = false;
    (async () => {
      if (__DEV__ && !IS_VITALICIO_EDITION) {
        const saved = (await getSetting(db, TEST_PLAN_KEY).catch(() => null)) as PlanId | null;
        if (!cancelled && saved && PLAN_IDS.includes(saved)) setTestPlan(saved);
      }
      const stored = parseStoredLicense(await getSetting(db, LICENSE_KEY).catch(() => null));
      if (cancelled || touched.current || !stored) return;
      setLicense(stored);
      setActiveLicenseCode(stored.code);
      // Confere na ponte: renovada, vencida (fica guardada para o "Renovar" usar o mesmo código)
      // ou apagada (null). Sem internet ou com a ponte fora do ar, vale a guardada.
      try {
        const fresh = await checkLicense(stored.code);
        if (cancelled || touched.current) return;
        keepLicense(fresh);
      } catch (error) {
        if (!(error instanceof BillingError)) throw error;
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [db, keepLicense]);

  const setPlan = useCallback(
    (next: PlanId) => {
      if (IS_VITALICIO_EDITION || !__DEV__) return;
      setTestPlan(next);
      setSetting(db, TEST_PLAN_KEY, next).catch(() => {});
    },
    [db]
  );

  const activate = useCallback(
    async (code: string) => {
      const found = await checkLicense(code);
      if (found) keepLicense(found);
      return found;
    },
    [keepLicense]
  );

  const plan: PlanId = IS_VITALICIO_EDITION
    ? 'vitalicio'
    : __DEV__ && testPlan !== 'base'
      ? testPlan
      : effectivePlan(license);

  const value = useMemo(
    () => ({ plan, license, setPlan, saveLicense: keepLicense, activate }),
    [plan, license, setPlan, keepLicense, activate]
  );
  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error('usePlan precisa estar dentro de PlanProvider');
  return ctx;
}
