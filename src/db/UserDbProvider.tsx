import * as SQLite from 'expo-sqlite';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { shiftPsalm46 } from './migrations';

const UserDbContext = createContext<SQLite.SQLiteDatabase | null>(null);

const SCHEMA_VERSION = 3;

/**
 * Configurações por conexão: precisam rodar toda vez que o banco é aberto, não só na criação.
 * `synchronous = FULL` faz cada gravação ir para o disco antes de retornar, então destaques,
 * favoritos e anotações sobrevivem ao app ser fechado ou morto pelo sistema logo em seguida.
 */
async function configureConnection(db: SQLite.SQLiteDatabase) {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
  `);
}

async function initUserDatabase(db: SQLite.SQLiteDatabase) {
  await configureConnection(db);

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = row?.user_version ?? 0;
  if (currentVersion >= SCHEMA_VERSION) return;

  // Tudo ou nada: se a migração falhar no meio, o banco volta ao estado anterior.
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_log (
        date TEXT PRIMARY KEY,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        book_abbrev TEXT,
        book_name TEXT,
        chapter INTEGER,
        verse INTEGER,
        verse_text TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS favorites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_abbrev TEXT NOT NULL,
        book_name TEXT NOT NULL,
        chapter INTEGER NOT NULL,
        verse INTEGER NOT NULL,
        verse_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(book_abbrev, chapter, verse)
      );

      CREATE TABLE IF NOT EXISTS highlights (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_abbrev TEXT NOT NULL,
        chapter INTEGER NOT NULL,
        verse INTEGER NOT NULL,
        color TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(book_abbrev, chapter, verse)
      );

      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
    // Banco novo (versão 0) não tem nada para acertar.
    if (currentVersion > 0 && currentVersion < 3) await shiftPsalm46(db);
  });
}

/**
 * No navegador o banco precisa de acesso exclusivo aos arquivos do site. Se o app estiver
 * aberto em outra aba (ou preso em segundo plano), o Safari recusa com um "UnknownError".
 * Tentar de novo na mesma página não adianta (a tentativa que falhou deixa arquivos presos),
 * então recarregamos a página algumas vezes antes de mostrar o erro.
 */
const WEB_RETRY_KEY = 'userdb-open-retries';
const WEB_MAX_RETRIES = 2;

function webStorage(): Storage | null {
  try {
    return Platform.OS === 'web' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** Recarrega a página para tentar de novo. Devolve false quando as tentativas acabaram. */
function retryWithReload(): boolean {
  const storage = webStorage();
  if (!storage) return false;
  const tries = Number(storage.getItem(WEB_RETRY_KEY) ?? 0);
  if (tries >= WEB_MAX_RETRIES) return false;
  storage.setItem(WEB_RETRY_KEY, String(tries + 1));
  setTimeout(() => window.location.reload(), 1200);
  return true;
}

function reloadNow() {
  webStorage()?.removeItem(WEB_RETRY_KEY);
  window.location.reload();
}

/** Copia o que está no arquivo WAL para o arquivo principal do banco. */
async function checkpoint(db: SQLite.SQLiteDatabase) {
  try {
    await db.execAsync('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch {
    // Se houver uma gravação em andamento o checkpoint fica para a próxima vez; nada se perde.
  }
}

export function UserDbProvider({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback: React.ReactNode;
}) {
  const [db, setDb] = useState<SQLite.SQLiteDatabase | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const database = await SQLite.openDatabaseAsync('userdata.db');
        await initUserDatabase(database);
        webStorage()?.removeItem(WEB_RETRY_KEY);
        if (!cancelled) setDb(database);
      } catch (e) {
        if (cancelled) return;
        if (retryWithReload()) return; // continua na tela de carregando até recarregar
        setError(e as Error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!db) return;
    // Ao ir para segundo plano o sistema pode matar o app a qualquer momento,
    // então consolidamos tudo no arquivo principal do banco.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') checkpoint(db);
    });
    return () => subscription.remove();
  }, [db]);

  if (error) {
    if (Platform.OS === 'web') {
      return (
        <View style={styles.center}>
          <Text style={styles.errorText}>Não foi possível abrir seus dados.</Text>
          <Text style={styles.errorHelp}>
            O App do Pentecostal pode estar aberto em outra aba ou janela. Feche as outras e toque
            em Tentar de novo. Se você abriu o link pelo WhatsApp ou Instagram, abra no Safari.
          </Text>
          <Pressable style={styles.retryButton} onPress={reloadNow} accessibilityRole="button">
            <Text style={styles.retryText}>Tentar de novo</Text>
          </Pressable>
          <Text style={styles.errorDetail}>{error.message}</Text>
        </View>
      );
    }
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>Erro ao abrir o banco de dados local.</Text>
        <Text style={styles.errorDetail}>{error.message}</Text>
      </View>
    );
  }

  if (!db) return <>{fallback}</>;

  return <UserDbContext.Provider value={db}>{children}</UserDbContext.Provider>;
}

export function useUserDb(): SQLite.SQLiteDatabase {
  const db = useContext(UserDbContext);
  if (!db) throw new Error('useUserDb precisa ser usado dentro de UserDbProvider');
  return db;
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
  errorHelp: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 10,
    maxWidth: 360,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 18,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  errorDetail: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 8,
    textAlign: 'center',
  },
});
