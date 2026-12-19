import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { listNotes } from '../db/userQueries';
import { useUserDb } from '../db/UserDbProvider';
import { buildIndex, findSimilar, type SimilarIndex } from '../ml/similar';
import type { ThemeColors } from '../theme';
import type { Note } from '../types';
import { noteToPlainText } from '../utils/noteFormat';

/** Com menos texto que isso, ainda não dá para comparar assuntos. */
const MIN_TEXT = 40;
/** Espera a pessoa parar de digitar antes de comparar. */
const DEBOUNCE_MS = 1500;

/** Último índice montado: só é refeito quando alguma anotação muda. */
let cached: { signature: string; index: SimilarIndex } | null = null;

function indexFor(notes: Note[]): SimilarIndex {
  const signature = notes.map((n) => `${n.id}:${n.updated_at}`).join('|');
  if (cached?.signature !== signature) {
    const docs = notes.map((n) => ({ id: n.id, text: `${n.title}\n${noteToPlainText(n.content)}` }));
    cached = { signature, index: buildIndex(docs) };
  }
  return cached.index;
}

interface Props {
  /** Texto da anotação aberta (título e conteúdo). */
  text: string;
  /** Anotação aberta: não aparece na própria lista. */
  excludeId?: number | null;
  onOpen: (noteId: number) => void;
}

/**
 * Anotações antigas sobre o mesmo assunto (aprendizado de máquina no aparelho): quem prega
 * sobre Davi de novo reencontra o que já escreveu sobre Davi.
 */
export function SimilarNotes({ text, excludeId, onOpen }: Props) {
  const db = useUserDb();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [similar, setSimilar] = useState<Note[]>([]);

  useEffect(() => {
    if (text.trim().length < MIN_TEXT) {
      setSimilar([]);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      // A anotação aberta fica de fora do índice: ela salva sozinha e mudaria o índice sempre.
      const notes = (await listNotes(db).catch(() => [] as Note[])).filter((n) => n.id !== excludeId);
      const hits = findSimilar(indexFor(notes), text, { max: 3 });
      const byId = new Map(notes.map((n) => [n.id, n]));
      if (alive) setSimilar(hits.map((h) => byId.get(h.id)).filter((n): n is Note => !!n));
    }, DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [db, text, excludeId]);

  if (similar.length === 0) return null;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Ionicons name="documents-outline" size={15} color={colors.primary} />
        <Text style={styles.title}>Você já escreveu sobre isso</Text>
      </View>
      {similar.map((note) => (
        <Pressable key={note.id} style={styles.card} onPress={() => onOpen(note.id)} accessibilityRole="button">
          <Text style={styles.noteTitle} numberOfLines={1}>
            {note.title || 'Sem título'}
          </Text>
          <Text style={styles.preview} numberOfLines={2}>
            {noteToPlainText(note.content)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { gap: 8, marginTop: 14 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    title: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 12,
      gap: 4,
    },
    noteTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    preview: { fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  });
}
