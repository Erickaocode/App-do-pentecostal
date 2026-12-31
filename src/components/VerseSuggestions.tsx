import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { aiSuggestVerses } from '../ai/aiSuggest';
import type { AiEngine } from '../ai/engine';
import { canUseCloudSuggestion, recordCloudSuggestion } from '../ai/usage';
import { useBible } from '../context/BibleContext';
import { confidentTheme, loadFeedback, notePicked, noteShown, themeModel } from '../ml/brain';
import { detectIntent, INTENT_LABEL } from '../ml/intent';
import { rankGroups, rankThemeGroups, verseKey } from '../ml/rank';
import { usePlan } from '../context/PlanContext';
import { useProfile } from '../context/ProfileContext';
import { useTheme } from '../context/ThemeContext';
import { EksBadge } from './EksLogo';
import { getBooks, type VerseWithBook } from '../db/bibleQueries';
import { useUserDb } from '../db/UserDbProvider';
import { citedVerseKeys } from '../suggest/references';
import { suggestVerses, type SuggestionGroup } from '../suggest/suggestVerses';
import type { ThemeColors } from '../theme';

/**
 * A referência aparece inteira no texto? "João 3:16" não conta como "João 3:1",
 * nem "1 João 4:8" como "João 4:8".
 */
function isCited(text: string, verse: VerseWithBook): boolean {
  const ref = `${verse.book_name} ${verse.chapter}:${verse.verse}`;
  for (let i = text.indexOf(ref); i >= 0; i = text.indexOf(ref, i + 1)) {
    const before = text.slice(Math.max(0, i - 2), i);
    const after = text.charAt(i + ref.length);
    if (/\d/.test(after)) continue; // "João 3:16" procurando "João 3:1"
    if (/[A-Za-zÀ-ÿ\d]$/.test(before) || /\d $/.test(before)) continue; // "1 João 4:8"
    return true;
  }
  return false;
}

/** Versículo já inserido pelas sugestões: "Romanos 2:1 — “..." (o separador da anotação). */
function isInserted(text: string, verse: VerseWithBook): boolean {
  return text.includes(`${verse.book_name} ${verse.chapter}:${verse.verse} — “`);
}

/** Conta, para o aprendizado, os versículos e temas que apareceram (sem esperar a gravação). */
function logShown(userDb: Parameters<typeof noteShown>[0], list: SuggestionGroup[]): void {
  const keys = list.flatMap((g) => g.items.map((i) => verseKey(i.verse)));
  const themeNames = list.filter((g) => g.kind === 'theme').map((g) => g.title);
  if (keys.length > 0) noteShown(userDb, keys, themeNames).catch(() => {});
}

/** Com menos que isso ainda não dá para entender do que a anotação fala. */
const MIN_TEXT_LENGTH = 12;

const GROUP_ICONS: Record<SuggestionGroup['kind'], keyof typeof Ionicons.glyphMap> = {
  ai: 'sparkles',
  passage: 'book-outline',
  theme: 'pricetag-outline',
  person: 'person-outline',
  reference: 'link-outline',
  words: 'text-outline',
};

interface Props {
  /** Texto analisado: título, conteúdo e, se houver, o versículo da anotação. */
  text: string;
  exclude?: { bookAbbrev: string; chapter: number; verse: number };
  /** Referências já citadas na anotação (ex: "Filipenses 4:6"), que não precisam ser sugeridas de novo. */
  citedText: string;
  onInsert: (verse: VerseWithBook) => void;
  onOpen: (verse: VerseWithBook) => void;
  /** Muda a cada toque no botão de sugestões do topo da tela, que pede uma busca. */
  suggestSignal?: number;
  /** Com a IA ligada, ela também lê o texto e indica versículos pelo sentido.
   *  Devolve o motor na hora do uso (pode pedir o aceite da pessoa) ou null. */
  prepareAi?: () => Promise<AiEngine | null>;
}

export function VerseSuggestions({
  text,
  exclude,
  citedText,
  onInsert,
  onOpen,
  suggestSignal = 0,
  prepareAi,
}: Props) {
  const { db, themeDb } = useBible();
  const userDb = useUserDb();
  const { plan } = usePlan();
  const { guidance } = useProfile();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [groups, setGroups] = useState<SuggestionGroup[]>([]);
  const [loading, setLoading] = useState(false);
  // Texto usado na última busca: se a pessoa continuar escrevendo, o botão oferece atualizar.
  const [searchedText, setSearchedText] = useState<string | null>(null);
  const request = useRef(0);

  // Ao trocar a versão da Bíblia, as sugestões antigas estão em outra versão.
  useEffect(() => {
    request.current += 1;
    setGroups([]);
    setSearchedText(null);
    setLoading(false);
  }, [db]);

  const enoughText = text.trim().length >= MIN_TEXT_LENGTH;
  const searched = searchedText !== null;
  const outdated = searched && searchedText !== text;

  async function handleSuggest() {
    if (!enoughText || loading) return;
    // Fecha o teclado para os resultados aparecerem na tela, e não escondidos atrás dele.
    Keyboard.dismiss();
    const current = ++request.current;
    setLoading(true);
    try {
      // Modelo de temas ajustado para a pessoa; se falhar, as sugestões seguem sem ele.
      const model = await themeModel(themeDb, userDb).catch(() => undefined);
      const feedback = await loadFeedback(userDb).catch(() => null);
      const raw = await suggestVerses(db, text, { exclude, model, themeDb });
      // Sobem os versículos que a pessoa costuma inserir e os temas que ela mais aproveita.
      const found = feedback ? rankThemeGroups(rankGroups(raw, feedback), feedback) : raw;
      // Uma busca antiga que termina depois não pode substituir a mais recente.
      if (current !== request.current) return;
      // Se preparar a IA falhar, ficam as sugestões feitas no aparelho.
      let engine = prepareAi ? await prepareAi().catch(() => null) : null;
      // A nuvem tem cota diária; acabou, fica só o motor do app, sem aviso.
      if (engine?.kind === 'cloud' && !(await canUseCloudSuggestion(userDb, plan))) engine = null;
      if (current !== request.current) return;
      if (engine) {
        // As sugestões sem internet já aparecem; as da IA chegam depois, no topo.
        setGroups(found);
        setSearchedText(text);
        logShown(userDb, found);
        const skip = new Set(
          found.flatMap((g) => g.items.map(({ verse: v }) => `${v.book_abbrev}:${v.chapter}:${v.verse}`))
        );
        if (exclude) skip.add(`${exclude.bookAbbrev}:${exclude.chapter}:${exclude.verse}`);
        // O que a pessoa já citou (até por sigla, "Rm 8:28") a IA não sugere de novo.
        const books = await getBooks(db).catch(() => []);
        for (const key of citedVerseKeys(text, books)) skip.add(key);
        try {
          let via: 'cloud' | 'ollama' | null = null;
          // Os temas achados no aparelho vão como dica para a IA entender mais rápido.
          const hints = found.filter((g) => g.kind === 'theme' || g.kind === 'person').map((g) => g.title);
          const items = await aiSuggestVerses(
            db,
            engine,
            text,
            skip,
            guidance,
            (v) => {
              via = v;
            },
            hints
          );
          // Só conta a cota quando a nuvem respondeu de fato (o Ollama reserva não conta).
          if (via === 'cloud' && items.length > 0) recordCloudSuggestion(userDb);
          if (current !== request.current) return;
          if (items.length > 0) {
            const aiGroup: SuggestionGroup = { key: 'ai', kind: 'ai', title: 'Sugestões do EKS AI', items };
            setGroups([aiGroup, ...found]);
            logShown(userDb, [aiGroup]);
          }
        } catch {
          // Sem aviso: ficam as sugestões feitas no aparelho.
        }
        return;
      }
      setGroups(found);
      setSearchedText(text);
      logShown(userDb, found);
    } catch {
      if (current === request.current) setGroups([]);
    } finally {
      if (current === request.current) setLoading(false);
    }
  }

  /** Insere e ensina o app: o texto da anotação passa a apontar para o tema do grupo. */
  function handleInsert(group: SuggestionGroup, verse: VerseWithBook) {
    onInsert(verse);
    // Grupo de tema ensina o próprio tema; os do EKS AI, o tema que o modelo vê com certeza.
    const theme =
      group.kind === 'theme'
        ? Promise.resolve(group.title)
        : group.kind === 'ai'
          ? confidentTheme(themeDb, userDb, text).catch(() => undefined)
          : Promise.resolve(undefined);
    theme.then((t) => notePicked(userDb, verseKey(verse), t, text)).catch(() => {});
  }

  useEffect(() => {
    if (suggestSignal > 0) handleSuggest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestSignal]);

  // Versículos que a pessoa já citou ou inseriu saem da lista; grupos que ficarem vazios
  // somem. No trecho que ela escreveu ("Romanos 2:1-4") a referência já está no texto, então
  // ali só sai o que ela inseriu.
  const visible = groups
    .map((group) => ({
      ...group,
      items: group.items.filter(({ verse }) =>
        group.kind === 'passage' ? !isInserted(citedText, verse) : !isCited(citedText, verse)
      ),
    }))
    .filter((group) => group.items.length > 0);

  const showButton = !searched || outdated || loading;
  // Tipo da anotação visto pelo aprendizado de máquina (só depois de uma busca).
  const intent = useMemo(() => (searchedText ? detectIntent(searchedText) : null), [searchedText]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Ionicons name="sparkles-outline" size={16} color={colors.primary} />
        <Text style={styles.title}>Versículos relacionados</Text>
      </View>

      {intent && !loading ? (
        <View style={styles.intent}>
          <Ionicons name="bulb-outline" size={13} color={colors.textSecondary} />
          <Text style={styles.intentText}>{INTENT_LABEL[intent]}</Text>
        </View>
      ) : null}

      {!searched ? (
        <Text style={styles.hint}>
          {enoughText
            ? 'Toque no botão para ver versículos que combinam com o que você escreveu.'
            : 'Escreva um pouco sobre o que está sentindo ou aprendendo e toque no botão para ver versículos que combinam com o seu texto.'}
        </Text>
      ) : null}

      {showButton ? (
        <Pressable
          style={({ pressed }) => [
            styles.suggestButton,
            (!enoughText || loading) && styles.suggestButtonDisabled,
            pressed && styles.suggestButtonPressed,
          ]}
          onPress={handleSuggest}
          disabled={!enoughText || loading}
        >
          {loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name={outdated ? 'refresh' : 'sparkles'} size={17} color={colors.primary} />
          )}
          <Text style={styles.suggestButtonText}>
            {loading ? 'Procurando...' : outdated ? 'Atualizar sugestões' : 'Sugerir versículos'}
          </Text>
        </Pressable>
      ) : null}

      {searched && !loading && visible.length === 0 ? (
        <Text style={styles.hint}>
          Não encontramos versículos para este texto. Tente contar um pouco mais.
        </Text>
      ) : null}

      {visible.map((group) => (
        <View key={group.key} style={styles.group}>
          <View style={styles.groupHeader}>
            {group.kind === 'ai' ? (
              <EksBadge size={14} />
            ) : (
              <Ionicons name={GROUP_ICONS[group.kind]} size={14} color={colors.textSecondary} />
            )}
            <Text style={styles.groupTitle}>{group.title}</Text>
          </View>
          {group.items.map(({ verse, detail }) => (
            <Pressable key={verse.id} style={styles.card} onPress={() => onOpen(verse)}>
              <Text style={styles.ref}>
                {verse.book_name} {verse.chapter}:{verse.verse}
              </Text>
              {detail ? <Text style={styles.detail}>{detail}</Text> : null}
              <Text style={styles.verseText} numberOfLines={3}>
                {verse.text}
              </Text>
              <View style={styles.actions}>
                <Pressable style={styles.action} onPress={() => handleInsert(group, verse)} hitSlop={6}>
                  <Ionicons name="add-circle-outline" size={17} color={colors.primary} />
                  <Text style={styles.actionText}>Inserir na anotação</Text>
                </Pressable>
                <Pressable style={styles.action} onPress={() => onOpen(verse)} hitSlop={6}>
                  <Ionicons name="book-outline" size={16} color={colors.textSecondary} />
                  <Text style={[styles.actionText, styles.actionTextMuted]}>Ler</Text>
                </Pressable>
              </View>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { gap: 10 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    title: {
      flex: 1,
      fontSize: 13,
      fontWeight: '700',
      color: colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    hint: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
    intent: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    intentText: { flex: 1, fontSize: 12, fontStyle: 'italic', color: colors.textSecondary },
    suggestButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: colors.surfaceAlt,
    },
    suggestButtonDisabled: { opacity: 0.45 },
    suggestButtonPressed: { opacity: 0.7 },
    suggestButtonText: { fontSize: 15, fontWeight: '700', color: colors.primary },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 14,
      gap: 6,
    },
    group: { gap: 8, marginTop: 4 },
    groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    groupTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    ref: { fontSize: 14, fontWeight: '700', color: colors.primary },
    detail: { fontSize: 12, fontStyle: 'italic', color: colors.textSecondary },
    verseText: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
    actions: { flexDirection: 'row', gap: 18, marginTop: 4 },
    action: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    actionText: { fontSize: 13, fontWeight: '600', color: colors.primary },
    actionTextMuted: { color: colors.textSecondary },
  });
}
