import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { NOT_COVERED_TEXT, type BookInsights } from '../ai/bookInsights';
import { askBookInsights, BookExpiredError, loadSavedBook, saveBook, type BookFile } from '../ai/books';
import { engineLabel, type AiEngine } from '../ai/engine';
import {
  generateOutline,
  outlineSignature,
  outlineToHtml,
  verseLabel,
  type SermonOutline,
} from '../ai/outline';
import { useBible } from '../context/BibleContext';
import { useProfile } from '../context/ProfileContext';
import { useTheme } from '../context/ThemeContext';
import { useUserDb } from '../db/UserDbProvider';
import { EksBadge } from './EksLogo';
import { revealFocusedInput } from '../hooks/useKeyboardInset';
import type { ThemeColors } from '../theme';

interface Props {
  /** Título da anotação: vira o tema do esboço se a pessoa não digitar outro. */
  noteTitle: string;
  /** O que já está escrito, para a IA seguir a mesma linha. */
  noteText: string;
  engine: AiEngine | null;
  /** Motor na hora do uso (pode pedir o aceite da pessoa) ou null. */
  prepareAi: () => Promise<AiEngine | null>;
  onInsertHtml: (html: string) => void;
  onOpenSettings: () => void;
  /** "Escrever no meu estilo": liga/desliga e busca os trechos das anotações antigas. */
  styleEnabled: boolean;
  onStyleChange: (enabled: boolean) => void;
  loadStyleSamples: () => Promise<string>;
  /** Avisa quando um campo do painel está com o teclado aberto. */
  onTypingChange?: (typing: boolean) => void;
}

/** "Me dá um esboço": a pessoa escreve o tema e recebe a pregação estruturada com versículos. */
export function SermonOutlinePanel({
  noteTitle,
  noteText,
  engine,
  prepareAi,
  onInsertHtml,
  onOpenSettings,
  styleEnabled,
  onStyleChange,
  loadStyleSamples,
  onTypingChange,
}: Props) {
  const { db, themeDb, version } = useBible();
  const { guidance } = useProfile();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [topic, setTopic] = useState('');
  const [baseText, setBaseText] = useState('');
  const [loading, setLoading] = useState(false);
  const [outline, setOutline] = useState<SermonOutline | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [inserted, setInserted] = useState(false);
  const request = useRef(0);
  // Observações do livro em PDF (opcional): só com livro enviado e o EKS AI na nuvem.
  const userDb = useUserDb();
  const [book, setBook] = useState<BookFile | null>(null);
  const [insights, setInsights] = useState<BookInsights | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsWarning, setInsightsWarning] = useState<string | null>(null);
  const insightsRequest = useRef(0);
  const cloudOn = engine?.kind === 'cloud';

  // O livro pode ter sido enviado na aba Livros depois que este painel abriu.
  const refreshBook = useCallback(() => {
    loadSavedBook(userDb).then(setBook).catch(() => {});
  }, [userDb]);
  useEffect(refreshBook, [refreshBook]);

  function clearInsights() {
    insightsRequest.current++;
    setInsights(null);
    setInsightsLoading(false);
    setInsightsWarning(null);
  }

  const effectiveTopic = topic.trim() || noteTitle.trim();

  async function handleGenerate() {
    if (!effectiveTopic || loading) return;
    Keyboard.dismiss();
    const current = ++request.current;
    setLoading(true);
    setWarning(null);
    setInserted(false);
    clearInsights();
    refreshBook();
    try {
      const ready = await prepareAi();
      if (current !== request.current) return;
      const style = ready && styleEnabled ? await loadStyleSamples().catch(() => '') : '';
      const result = await generateOutline(
        db,
        {
          title: effectiveTopic,
          baseText: baseText.trim() || undefined,
          notes: noteText,
          style,
          profile: guidance,
          bible: version.name,
        },
        ready,
        themeDb
      );
      if (current !== request.current) return;
      setOutline(result.outline);
      setWarning(result.warning ?? null);
    } catch {
      if (current === request.current) setWarning('Não foi possível montar o esboço. Tente outro tema.');
    } finally {
      if (current === request.current) setLoading(false);
    }
  }

  async function handleInsights() {
    if (!outline || !book || insightsLoading) return;
    const current = ++insightsRequest.current;
    setInsightsLoading(true);
    setInsightsWarning(null);
    try {
      const result = await askBookInsights(book, outline.title, outline.points, guidance);
      if (current !== insightsRequest.current) return;
      setInsights(result);
      setInserted(false);
    } catch (error) {
      if (current !== insightsRequest.current) return;
      if (error instanceof BookExpiredError) {
        setBook(null);
        saveBook(userDb, null).catch(() => {});
      }
      setInsightsWarning((error as Error).message || 'Não foi possível ler o livro.');
    } finally {
      if (current === insightsRequest.current) setInsightsLoading(false);
    }
  }

  function handleInsert() {
    if (!outline) return;
    onInsertHtml(outlineToHtml(outline, insights));
    setInserted(true);
  }

  return (
    <View style={styles.container}>
      <Pressable onPress={onOpenSettings} style={styles.mode}>
        {engine ? (
          <EksBadge size={16} />
        ) : (
          <Ionicons name="cloud-offline-outline" size={14} color={colors.textSecondary} />
        )}
        <Text style={[styles.modeText, !!engine && styles.modeTextOn]} numberOfLines={2}>
          {engine
            ? `${engineLabel(engine)} · online: esboço completo; offline: esboço básico`
            : 'EKS AI desligado: esboço básico no aparelho. Toque para ligar.'}
        </Text>
      </Pressable>

      <Text style={styles.label}>Tema ou título da pregação</Text>
      <TextInput
        style={styles.input}
        value={topic}
        onChangeText={setTopic}
        placeholder={noteTitle.trim() || 'Ex.: A fé que vence gigantes'}
        placeholderTextColor={colors.textSecondary}
        returnKeyType="done"
        onSubmitEditing={handleGenerate}
        onFocus={() => {
          onTypingChange?.(true);
          revealFocusedInput();
        }}
      />
      <Text style={styles.label}>Texto base (opcional)</Text>
      <TextInput
        style={styles.input}
        value={baseText}
        onChangeText={setBaseText}
        placeholder="Ex.: 1 Samuel 17:45"
        placeholderTextColor={colors.textSecondary}
        returnKeyType="done"
        onSubmitEditing={handleGenerate}
        onFocus={() => {
          onTypingChange?.(true);
          revealFocusedInput();
        }}
      />

      {engine ? (
        <Pressable
          onPress={() => onStyleChange(!styleEnabled)}
          style={styles.styleRow}
          accessibilityRole="switch"
          accessibilityState={{ checked: styleEnabled }}
        >
          <Ionicons
            name={styleEnabled ? 'checkbox' : 'square-outline'}
            size={20}
            color={colors.primary}
          />
          <View style={styles.styleText}>
            <Text style={styles.styleTitle}>Escrever no meu estilo</Text>
            <Text style={styles.hint}>
              O EKS AI lê trechos das suas 3 anotações mais longas e recentes para pregar do seu jeito.
            </Text>
          </View>
        </Pressable>
      ) : null}

      <Pressable
        style={({ pressed }) => [
          styles.generate,
          (!effectiveTopic || loading) && styles.disabled,
          pressed && styles.pressed,
        ]}
        onPress={handleGenerate}
        disabled={!effectiveTopic || loading}
      >
        {loading ? (
          <ActivityIndicator size="small" color={colors.surface} />
        ) : (
          <Ionicons name={outline ? 'refresh' : 'sparkles'} size={17} color={colors.surface} />
        )}
        <Text style={styles.generateText}>
          {loading ? (engine ? 'O EKS AI está escrevendo...' : 'Montando...') : outline ? 'Gerar outro' : 'Gerar esboço'}
        </Text>
      </Pressable>
      {loading && engine?.kind === 'ollama' ? (
        <Text style={styles.hint}>No computador, a IA pode levar até um minuto.</Text>
      ) : null}

      {warning ? <Text style={styles.warning}>{warning}</Text> : null}

      {outline && !loading ? (
        <View style={styles.preview}>
          <Text style={styles.previewTitle}>{outline.title}</Text>
          {outline.baseVerse ? (
            <Text style={styles.base}>
              Texto base: {verseLabel(outline.baseVerse)} — “{outline.baseVerse.text}”
            </Text>
          ) : null}
          <Section title="Estudo do texto base" text={outline.study} styles={styles} />
          {insights ? (
            <View style={styles.bookBox}>
              <Text style={styles.bookBoxTitle}>Sobre este livro</Text>
              <Text style={styles.body}>{insights.about}</Text>
              {!insights.covered ? <Text style={styles.bookMissing}>{NOT_COVERED_TEXT}</Text> : null}
            </View>
          ) : null}
          <Section title="Introdução" text={outline.introduction} styles={styles} />
          {outline.points.map((point, i) => (
            <View key={i} style={styles.section}>
              <Text style={styles.sectionTitle}>
                {i + 1}. {point.title}
              </Text>
              {point.explanation ? <Text style={styles.body}>{point.explanation}</Text> : null}
              {point.verses.map((v) => (
                <Text key={v.id} style={styles.verse}>
                  <Text style={styles.verseRef}>{verseLabel(v)}</Text> — {v.text}
                </Text>
              ))}
              {insights?.covered && insights.points[i] ? (
                <View style={styles.bookBox}>
                  <Text style={styles.bookBoxTitle}>Do livro</Text>
                  <Text style={styles.body}>{insights.points[i]}</Text>
                </View>
              ) : null}
            </View>
          ))}
          <Section title="Aplicação" text={outline.application} styles={styles} />
          <Section title="Conclusão" text={outline.conclusion} styles={styles} />
          {outline.aid.illustration || outline.aid.phrases.length || outline.aid.tips.length ? (
            <View style={[styles.section, styles.aid]}>
              <Text style={styles.sectionTitle}>Auxílio para pregar</Text>
              {outline.aid.illustration ? (
                <Text style={styles.body}>
                  <Text style={styles.aidLabel}>Ilustração: </Text>
                  {outline.aid.illustration}
                </Text>
              ) : null}
              {outline.aid.phrases.length ? (
                <Text style={styles.aidLabel}>Frases de impacto</Text>
              ) : null}
              {outline.aid.phrases.map((phrase, i) => (
                <Text key={`f${i}`} style={styles.body}>
                  • {phrase}
                </Text>
              ))}
              {outline.aid.tips.length ? <Text style={styles.aidLabel}>Dicas para pregar</Text> : null}
              {outline.aid.tips.map((tip, i) => (
                <Text key={`d${i}`} style={styles.body}>
                  • {tip}
                </Text>
              ))}
            </View>
          ) : null}
          <Text style={styles.signature}>{outlineSignature(outline)}</Text>

          {book && cloudOn && !insights ? (
            <Pressable
              style={({ pressed }) => [styles.bookButton, insightsLoading && styles.disabled, pressed && styles.pressed]}
              onPress={handleInsights}
              disabled={insightsLoading}
            >
              {insightsLoading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="library-outline" size={17} color={colors.primary} />
              )}
              <View style={styles.styleText}>
                <Text style={styles.insertText}>
                  {insightsLoading ? 'O EKS AI está lendo o livro...' : 'Trazer observações do livro'}
                </Text>
                <Text style={styles.hint} numberOfLines={1}>
                  Opcional · {book.title}
                </Text>
              </View>
            </Pressable>
          ) : null}
          {insightsWarning ? <Text style={styles.warning}>{insightsWarning}</Text> : null}

          <Pressable
            style={({ pressed }) => [styles.insert, pressed && styles.pressed]}
            onPress={handleInsert}
          >
            <Ionicons
              name={inserted ? 'checkmark-circle' : 'add-circle-outline'}
              size={18}
              color={colors.primary}
            />
            <Text style={styles.insertText}>
              {inserted ? 'Inserido na anotação' : 'Inserir esboço na anotação'}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Section({
  title,
  text,
  styles,
}: {
  title: string;
  text: string;
  styles: ReturnType<typeof createStyles>;
}) {
  if (!text) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.body}>{text}</Text>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { gap: 8 },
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
    aid: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: 10,
      padding: 10,
      gap: 4,
    },
    aidLabel: { fontSize: 13, fontWeight: '700', color: colors.primary, marginTop: 2 },
    signature: { fontSize: 11, fontStyle: 'italic', color: colors.textSecondary, textAlign: 'right' },
    modeTextOn: { color: colors.primary, fontWeight: '700' },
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
    generate: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginTop: 6,
      paddingVertical: 13,
      borderRadius: 12,
      backgroundColor: colors.primary,
    },
    generateText: { fontSize: 15, fontWeight: '700', color: colors.surface },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.7 },
    hint: { fontSize: 12, lineHeight: 17, color: colors.textSecondary },
    styleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
    styleText: { flex: 1, gap: 2 },
    styleTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    warning: { fontSize: 12, lineHeight: 17, color: colors.danger },
    preview: {
      marginTop: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 14,
      gap: 10,
    },
    previewTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
    base: { fontSize: 13, lineHeight: 19, fontStyle: 'italic', color: colors.textSecondary },
    section: { gap: 4 },
    sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.primary },
    body: { fontSize: 14, lineHeight: 20, color: colors.textPrimary },
    verse: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      borderLeftWidth: 3,
      borderLeftColor: colors.primary,
      paddingLeft: 8,
    },
    verseRef: { fontWeight: '700', color: colors.primary },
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
    bookButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    bookBox: {
      gap: 4,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 10,
      padding: 10,
      marginTop: 4,
    },
    bookBoxTitle: { fontSize: 12, fontWeight: '700', color: colors.primary, textTransform: 'uppercase' },
    bookMissing: { fontSize: 13, fontStyle: 'italic', color: colors.textSecondary },
  });
}
