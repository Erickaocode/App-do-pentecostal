import { Ionicons } from '@expo/vector-icons';
import type { SQLiteDatabase } from 'expo-sqlite';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { listNotes } from '../db/userQueries';
import { useUserDb } from '../db/UserDbProvider';
import { themeModel } from '../ml/brain';
import { topicsOfNotes, type ThemeCount } from '../ml/insights';
import type { ThemeColors } from '../theme';
import { noteToPlainText } from '../utils/noteFormat';

/** Com poucas anotações o resumo ainda não diz muita coisa. */
const MIN_NOTES = 3;

interface Props {
  bibleDb: SQLiteDatabase;
  /** Muda quando a tela volta a aparecer: o resumo é refeito com as anotações novas. */
  refreshKey?: number;
}

/** "Seus assuntos": temas mais presentes nas anotações, vistos pelo aprendizado de máquina. */
export function TopicsCard({ bibleDb, refreshKey = 0 }: Props) {
  const userDb = useUserDb();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [topics, setTopics] = useState<ThemeCount[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const notes = await listNotes(userDb).catch(() => []);
      if (notes.length < MIN_NOTES) {
        if (alive) setTopics([]);
        return;
      }
      const model = await themeModel(bibleDb, userDb).catch(() => null);
      if (!model || !alive) return;
      setTopics(topicsOfNotes(model, notes.map((n) => `${n.title}\n${noteToPlainText(n.content)}`), 4));
    })();
    return () => {
      alive = false;
    };
  }, [bibleDb, userDb, refreshKey]);

  if (topics.length === 0) return null;
  const max = topics[0].count;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="analytics-outline" size={16} color={colors.primary} />
        <Text style={styles.eyebrow}>Seus assuntos</Text>
      </View>
      <Text style={styles.hint}>O que mais aparece nas suas anotações</Text>
      {topics.map((t) => (
        <View key={t.theme} style={styles.row}>
          <Text style={styles.theme} numberOfLines={1}>
            {t.theme}
          </Text>
          <View style={styles.barTrack}>
            <View style={[styles.bar, { width: `${Math.max(12, (t.count / max) * 100)}%` }]} />
          </View>
          <Text style={styles.count}>{t.count}</Text>
        </View>
      ))}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      gap: 8,
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    eyebrow: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    hint: { fontSize: 13, color: colors.textSecondary, marginBottom: 2 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    theme: { width: '45%', fontSize: 13, color: colors.textPrimary },
    barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    bar: { height: 8, borderRadius: 4, backgroundColor: colors.primary },
    count: { width: 22, textAlign: 'right', fontSize: 12, color: colors.textSecondary },
  });
}
