import { Asset } from 'expo-asset';
import * as SQLite from 'expo-sqlite';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { assetHash } from '../bible/assetHash';
import { bibleVersions, defaultBibleVersion, findBibleVersion, type BibleVersion } from '../bible/versions';
import { useUserDb } from '../db/UserDbProvider';
import { getSetting, setSetting } from '../db/userQueries';
import { colors } from '../theme';
import { showMessage } from '../utils/dialogs';

const SETTING_KEY = 'bibleVersion';

interface BibleContextValue {
  db: SQLite.SQLiteDatabase;
  /** Sempre a versão padrão: a IA acha os assuntos nela, para não mudarem com a tradução. */
  themeDb: SQLite.SQLiteDatabase;
  version: BibleVersion;
  versions: BibleVersion[];
  setVersion: (id: string) => Promise<void>;
}

const BibleContext = createContext<BibleContextValue | null>(null);

/**
 * Copia o banco da versão para o aparelho e abre. Copia de novo quando o app traz um
 * banco diferente (texto corrigido), senão quem já instalou ficaria com a cópia antiga.
 */
async function openVersion(
  version: BibleVersion,
  userDb: SQLite.SQLiteDatabase
): Promise<SQLite.SQLiteDatabase> {
  const key = `bibleAsset:${version.id}`;
  const hash = assetHash(Asset.fromModule(version.asset));
  const copied = hash ? await getSetting(userDb, key).catch(() => null) : null;
  const forceOverwrite = !!hash && copied !== hash;
  const copy = (overwrite: boolean) =>
    SQLite.importDatabaseFromAssetAsync(version.fileName, { assetId: version.asset, forceOverwrite: overwrite });
  try {
    await copy(forceOverwrite);
    if (forceOverwrite && hash) await setSetting(userDb, key, hash).catch(() => {});
  } catch (e) {
    if (!forceOverwrite) throw e;
    // Sem internet no navegador: fica a cópia que já existe e o app tenta de novo na próxima vez.
    await copy(false);
  }
  return SQLite.openDatabaseAsync(version.fileName);
}

export function BibleProvider({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback: React.ReactNode;
}) {
  const userDb = useUserDb();
  const [current, setCurrent] = useState<Pick<BibleContextValue, 'version' | 'db' | 'themeDb'> | null>(null);
  const [error, setError] = useState<Error | null>(null);
  // Cada versão é aberta uma vez só; trocar de volta para ela é instantâneo.
  const opened = useRef(new Map<string, Promise<SQLite.SQLiteDatabase>>());

  const open = useCallback((version: BibleVersion) => {
    let promise = opened.current.get(version.id);
    if (!promise) {
      promise = openVersion(version, userDb);
      opened.current.set(version.id, promise);
      promise.catch(() => opened.current.delete(version.id));
    }
    return promise;
  }, [userDb]);

  /** Se a versão padrão não abrir, a IA usa a que está na tela. */
  const openThemeDb = useCallback(
    (db: SQLite.SQLiteDatabase) => open(defaultBibleVersion).catch(() => db),
    [open]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = findBibleVersion(await getSetting(userDb, SETTING_KEY).catch(() => null));
      let version = saved ?? defaultBibleVersion;
      let db: SQLite.SQLiteDatabase;
      try {
        db = await open(version);
      } catch (e) {
        if (version === defaultBibleVersion) throw e;
        // Se a versão salva falhar, a pessoa ainda consegue ler na versão padrão.
        version = defaultBibleVersion;
        db = await open(version);
      }
      const themeDb = await openThemeDb(db);
      if (!cancelled) setCurrent({ version, db, themeDb });
    })().catch((e) => {
      if (!cancelled) setError(e as Error);
    });
    return () => {
      cancelled = true;
    };
  }, [userDb, open, openThemeDb]);

  // Trocando de versão rápido, vale a última escolha, mesmo que outra termine de abrir depois.
  const switchRequest = useRef(0);

  const setVersion = useCallback(
    async (id: string) => {
      const version = findBibleVersion(id);
      if (!version) return;
      const request = ++switchRequest.current;
      try {
        const db = await open(version);
        const themeDb = await openThemeDb(db);
        if (request !== switchRequest.current) return;
        setCurrent({ version, db, themeDb });
        await setSetting(userDb, SETTING_KEY, version.id);
      } catch {
        showMessage('Não foi possível abrir esta versão', 'Tente novamente.');
      }
    },
    [userDb, open, openThemeDb]
  );

  const value = useMemo<BibleContextValue | null>(
    () => (current ? { ...current, versions: bibleVersions, setVersion } : null),
    [current, setVersion]
  );

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>Erro ao abrir a Bíblia.</Text>
        <Text style={styles.errorDetail}>{error.message}</Text>
      </View>
    );
  }

  if (!value) return <>{fallback}</>;

  return <BibleContext.Provider value={value}>{children}</BibleContext.Provider>;
}

export function useBible(): BibleContextValue {
  const ctx = useContext(BibleContext);
  if (!ctx) throw new Error('useBible precisa ser usado dentro de BibleProvider');
  return ctx;
}

/** Banco da versão da Bíblia escolhida no momento. */
export function useBibleDb(): SQLite.SQLiteDatabase {
  return useBible().db;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    padding: 24,
  },
  errorText: {
    color: colors.danger,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  errorDetail: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 8,
    textAlign: 'center',
  },
});
