import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useUserDb } from '../db/UserDbProvider';
import { getSetting, setSetting } from '../db/userQueries';
import { profileGuidance, type Profile } from '../profile/quiz';

const SETTING_KEY = 'profile';

interface ProfileContextValue {
  /** Resultado do quiz "Sua jornada" (null = ainda não fez). */
  profile: Profile | null;
  setProfile: (profile: Profile | null) => void;
  /** Instruções para o EKS AI se adaptar à pessoa ('' sem quiz). */
  guidance: string;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

/** Guarda o perfil no aparelho (nada vai para a internet além das instruções para a IA). */
export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const db = useUserDb();
  const [profile, setProfileState] = useState<Profile | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSetting(db, SETTING_KEY)
      .then((raw) => {
        if (cancelled || !raw) return;
        const parsed = JSON.parse(raw) as Profile;
        if (parsed?.faith) setProfileState(parsed);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [db]);

  const setProfile = useCallback(
    (next: Profile | null) => {
      setProfileState(next);
      setSetting(db, SETTING_KEY, next ? JSON.stringify(next) : '').catch(() => {});
    },
    [db]
  );

  const value = useMemo(
    () => ({ profile, setProfile, guidance: profileGuidance(profile) }),
    [profile, setProfile]
  );
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile precisa estar dentro de ProfileProvider');
  return ctx;
}
