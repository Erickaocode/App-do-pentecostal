import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  answerBlocks,
  answerToHtml,
  askBook,
  BookExpiredError,
  deleteBook,
  hasBookConsent,
  loadSavedBook,
  requestLabel,
  saveBook,
  saveBookConsent,
  themeName,
  uploadBook,
  type BookFile,
  type BookRequest,
} from '../ai/books';
import type { AiEngine } from '../ai/engine';
import { citation, resolveReferences, verseLabel } from '../ai/outline';
import { useBibleDb } from '../context/BibleContext';
import { useProfile } from '../context/ProfileContext';
import { useTheme } from '../context/ThemeContext';
import type { VerseWithBook } from '../db/bibleQueries';
import { useUserDb } from '../db/UserDbProvider';
import { revealFocusedInput } from '../hooks/useKeyboardInset';
import { confirmAction } from '../utils/dialogs';
import type { ThemeColors } from '../theme';
import { EksBadge } from './EksLogo';

interface Props {
  engine: AiEngine | null;
  onInsertHtml: (html: string) => void;
  onOpenSettings: () => void;
  /** Avisa quando o campo do painel está com o teclado aberto. */
  onTypingChange?: (typing: boolean) => void;
}

/** Uma pergunta da conversa sobre o livro, com a resposta e os versículos que ela cita. */
interface Turn {
  id: number;
  label: string;
  kind: BookRequest['kind'];
  prompt: string;
  answer: string;
  /** Versículos citados na resposta, com o texto da Bíblia do app. */
  verses: VerseWithBook[];
  inserted: boolean;
}

const QUICK_ACTIONS: { kind: 'summary' | 'themes' | 'outline' | 'study'; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { kind: 'summary', label: 'Resumo', icon: 'reader-outline' },
  { kind: 'themes', label: 'Temas do livro', icon: 'list-outline' },
  { kind: 'outline', label: 'Esboço', icon: 'mic-outline' },
  { kind: 'study', label: 'Estudo célula/EBD', icon: 'people-outline' },
];

/**
 * Livros em PDF: a pessoa envia um livro e conversa com o EKS AI sobre ele (resumo, temas,
 * esboço, estudo ou perguntas livres). Os versículos citados vêm conferidos na Bíblia do app.
 */
export function BookPanel({ engine, onInsertHtml, onOpenSettings, onTypingChange }: Props) {
  const db = useUserDb();
  const bibleDb = useBibleDb();
  const { guidance } = useProfile();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [book, setBook] = useState<BookFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [text, setText] = useState('');
  // Conversa em ordem; a tela mostra a mais recente primeiro.
  const [turns, setTurns] = useState<Turn[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const request = useRef(0);
  // Só o EKS AI na nuvem lê PDF (o Ollama não recebe arquivos).
  const cloudOn = engine?.kind === 'cloud';

  useEffect(() => {
    loadSavedBook(db).then(setBook).catch(() => {});
    hasBookConsent(db).then(setConsent).catch(() => {});
  }, [db]);

  async function handlePick() {
    if (uploading) return;
    setWarning(null);
    // Nada de esperar o banco aqui: no iPhone o seletor só abre colado no toque.
    if (!consent) {
      const accepted = await confirmAction({
        title: 'Enviar o livro ao EKS AI?',
        message:
          'Para ler o livro, o PDF é enviado ao Google Gemini, a IA por trás do EKS AI. ' +
          'Ele fica lá por até 48 horas para você fazer perguntas e depois é apagado ' +
          '(ou antes, quando você tirar o livro). Use livros que você tem direito de usar ' +
          'e evite arquivos com dados pessoais.',
        confirmText: 'Enviar',
      });
      if (!accepted) return;
      setConsent(true);
      saveBookConsent(db).catch(() => {});
    }
    const picked = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
      multiple: false,
    }).catch(() => null);
    const asset = picked && !picked.canceled ? picked.assets[0] : null;
    if (!asset) return;

    setUploading(true);
    try {
      const uploaded = await uploadBook(asset);
      if (book) deleteBook(book);
      setBook(uploaded);
      setTurns([]);
      saveBook(db, uploaded).catch(() => {});
    } catch (error) {
      setWarning((error as Error).message || 'Não foi possível enviar o PDF.');
    } finally {
      setUploading(false);
    }
  }

  function handleRemove() {
    if (book) deleteBook(book);
    setBook(null);
    setTurns([]);
    setWarning(null);
    saveBook(db, null).catch(() => {});
  }

  async function handleAsk(req: BookRequest) {
    if (!book || asking) return;
    Keyboard.dismiss();
    const current = ++request.current;
    setAsking(requestLabel(req));
    setWarning(null);
    try {
      const result = await askBook(book, req, { profile: guidance, history: turns });
      if (current !== request.current) return;
      if (!result.answer) throw new Error('O EKS AI não trouxe resposta. Tente de novo.');
      // Só entram versículos que existem: o texto vem da Bíblia do app, nunca da IA.
      const verses = req.kind === 'themes' ? [] : (await resolveReferences(bibleDb, [result.answer]).catch(() => [])).slice(0, 8);
      if (current !== request.current) return;
      setTurns((prev) => [
        ...prev,
        { id: current, label: requestLabel(req), kind: req.kind, ...result, verses, inserted: false },
      ]);
      setText('');
    } catch (error) {
      if (current !== request.current) return;
      if (error instanceof BookExpiredError) {
        setBook(null);
        setTurns([]);
        saveBook(db, null).catch(() => {});
      }
      setWarning((error as Error).message || 'Não foi possível ler o livro.');
    } finally {
      if (current === request.current) setAsking(null);
    }
  }

  function handleQuick(kind: (typeof QUICK_ACTIONS)[number]['kind']) {
    const topic = text.trim() || undefined;
    if (kind === 'outline' || kind === 'study') handleAsk({ kind, topic });
    else handleAsk({ kind });
  }

  /** Campo de texto: com conversa em andamento vira pergunta; sem, busca o tema no livro. */
  function handleSend() {
    const value = text.trim();
    if (!value) return;
    if (turns.length > 0 || value.endsWith('?')) handleAsk({ kind: 'followup', question: value });
    else handleAsk({ kind: 'topic', topic: value });
  }

  function handleInsert(turn: Turn) {
    const name = book?.title.replace(/\.pdf$/i, '') ?? 'Livro';
    onInsertHtml(answerToHtml(`${turn.label} — ${name}`, turn.answer, turn.verses.map(citation)));
    setTurns((prev) => prev.map((t) => (t.id === turn.id ? { ...t, inserted: true } : t)));
  }

  if (!cloudOn) {
    return (
      <View style={styles.container}>
        <Pressable onPress={onOpenSettings} style={styles.mode}>
          <Ionicons name="cloud-offline-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.modeText}>
            Ler livros em PDF precisa do EKS AI na nuvem (internet). Toque para ligar na aba IA.
          </Text>
        </Pressable>
      </View>
    );
  }

  const busy = uploading || !!asking;

  return (
    <View style={styles.container}>
      <View style={styles.mode}>
        <EksBadge size={16} />
        <Text style={[styles.modeText, styles.modeTextOn]}>
          Envie um livro em PDF e converse com o EKS AI sobre ele
        </Text>
      </View>

      {book ? (
        <View style={styles.bookCard}>
          <Ionicons name="document-text" size={22} color={colors.primary} />
          <Text style={styles.bookTitle} numberOfLines={2}>
            {book.title}
          </Text>
          <Pressable onPress={handlePick} disabled={busy} hitSlop={8} accessibilityLabel="Trocar o livro">
            <Ionicons name="swap-horizontal" size={20} color={colors.primary} />
          </Pressable>
          <Pressable onPress={handleRemove} disabled={busy} hitSlop={8} accessibilityLabel="Tirar o livro">
            <Ionicons name="close-circle-outline" size={20} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : (
        <Pressable
          style={({ pressed }) => [styles.pick, uploading && styles.disabled, pressed && styles.pressed]}
          onPress={handlePick}
          disabled={uploading}
        >
          {uploading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="cloud-upload-outline" size={20} color={colors.primary} />
          )}
          <Text style={styles.pickText}>{uploading ? 'Enviando o livro...' : 'Escolher PDF do livro'}</Text>
        </Pressable>
      )}
      {uploading ? (
        <Text style={styles.hint}>Livros grandes podem levar um minuto para enviar.</Text>
      ) : !book ? (
        <Text style={styles.hint}>
          Ex.: um livro de esboços de sermões, de teologia ou devocional. Até 50 MB.
        </Text>
      ) : null}

      {book ? (
        <>
          <View style={styles.chips}>
            {QUICK_ACTIONS.map((action) => (
              <Pressable
                key={action.kind}
                onPress={() => handleQuick(action.kind)}
                disabled={busy}
                style={({ pressed }) => [styles.chip, busy && styles.disabled, pressed && styles.pressed]}
              >
                <Ionicons name={action.icon} size={15} color={colors.primary} />
                <Text style={styles.chipText}>{action.label}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>
            {turns.length ? 'Pergunte mais sobre o livro' : 'Tema ou pergunta sobre o livro'}
          </Text>
          <View style={styles.sendRow}>
            <TextInput
              style={[styles.input, styles.flex]}
              value={text}
              onChangeText={setText}
              placeholder={
                turns.length ? 'Ex.: Explique melhor o segundo ponto' : 'Ex.: o perdão, a volta de Jesus, a fé'
              }
              placeholderTextColor={colors.textSecondary}
              returnKeyType="send"
              onSubmitEditing={handleSend}
              onFocus={() => {
                onTypingChange?.(true);
                revealFocusedInput();
              }}
            />
            <Pressable
              onPress={handleSend}
              disabled={busy || !text.trim()}
              style={({ pressed }) => [
                styles.send,
                (busy || !text.trim()) && styles.disabled,
                pressed && styles.pressed,
              ]}
              accessibilityLabel="Perguntar ao livro"
            >
              <Ionicons name="send" size={18} color={colors.surface} />
            </Pressable>
          </View>
          <Text style={styles.hint}>
            Com um tema escrito, o Esboço e o Estudo saem sobre ele. Sem tema, sobre o assunto principal do livro.
          </Text>
        </>
      ) : null}

      {asking ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.hint}>O EKS AI está lendo o livro: {asking}</Text>
        </View>
      ) : null}

      {warning ? <Text style={styles.warning}>{warning}</Text> : null}

      {turns.length > 1 && !asking ? (
        <Pressable onPress={() => setTurns([])} style={styles.clear} hitSlop={6}>
          <Ionicons name="trash-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.hint}>Limpar conversa</Text>
        </Pressable>
      ) : null}

      {[...turns].reverse().map((turn) => (
        <View key={turn.id} style={styles.preview}>
          <Text style={styles.previewTitle}>{turn.label}</Text>
          {answerBlocks(turn.answer).map((block, i) =>
            block.type === 'heading' ? (
              <Text key={i} style={styles.sectionTitle}>
                {block.text}
              </Text>
            ) : block.type === 'bullet' && turn.kind === 'themes' ? (
              // Na lista de temas, tocar num tema aprofunda nele.
              <Pressable
                key={i}
                onPress={() => handleAsk({ kind: 'topic', topic: themeName(block.text) })}
                disabled={busy}
                style={({ pressed }) => [styles.themeRow, pressed && styles.pressed]}
              >
                <Text style={[styles.body, styles.flex]}>• {block.text}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.primary} />
              </Pressable>
            ) : (
              <Text key={i} style={styles.body}>
                {block.type === 'bullet' ? `• ${block.text}` : block.text}
              </Text>
            )
          )}
          {turn.kind === 'themes' ? (
            <Text style={styles.hint}>Toque num tema para o EKS AI aprofundar.</Text>
          ) : null}
          {turn.verses.length ? (
            <View style={styles.verses}>
              <Text style={styles.sectionTitle}>Versículos citados</Text>
              {turn.verses.map((v) => (
                <Text key={v.id} style={styles.verse}>
                  <Text style={styles.verseRef}>{verseLabel(v)}</Text> — {v.text}
                </Text>
              ))}
            </View>
          ) : null}
          <Text style={styles.signature}>Gerado pelo EKS AI a partir do livro</Text>
          <Pressable
            style={({ pressed }) => [styles.insert, pressed && styles.pressed]}
            onPress={() => handleInsert(turn)}
          >
            <Ionicons
              name={turn.inserted ? 'checkmark-circle' : 'add-circle-outline'}
              size={18}
              color={colors.primary}
            />
            <Text style={styles.insertText}>{turn.inserted ? 'Inserido na anotação' : 'Inserir na anotação'}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { gap: 8 },
    flex: { flex: 1 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.surfaceAlt,
    },
    chipText: { fontSize: 13, fontWeight: '700', color: colors.primary },
    sendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    send: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    clear: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-end' },
    themeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 3 },
    verses: { gap: 6, marginTop: 4 },
    verse: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      borderLeftWidth: 3,
      borderLeftColor: colors.primary,
      paddingLeft: 8,
    },
    verseRef: { fontWeight: '700', color: colors.primary },
    mode: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    modeText: { flex: 1, fontSize: 12, color: colors.textSecondary },
    modeTextOn: { color: colors.primary, fontWeight: '700' },
    pick: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 16,
      borderRadius: 12,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    pickText: { fontSize: 15, fontWeight: '700', color: colors.primary },
    bookCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    bookTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    label: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginTop: 4 },
    // 16px: no iPhone, campos menores fazem a tela dar zoom ao tocar.
    input: {
      fontSize: 16,
      color: colors.textPrimary,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: colors.surface,
    },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.7 },
    hint: { fontSize: 12, lineHeight: 17, color: colors.textSecondary },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
    warning: { fontSize: 12, lineHeight: 17, color: colors.danger },
    preview: {
      marginTop: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 14,
      gap: 8,
    },
    previewTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
    sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.primary, marginTop: 4 },
    body: { fontSize: 14, lineHeight: 20, color: colors.textPrimary },
    signature: { fontSize: 11, fontStyle: 'italic', color: colors.textSecondary, textAlign: 'right' },
    insert: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 11,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: colors.surfaceAlt,
    },
    insertText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  });
}
