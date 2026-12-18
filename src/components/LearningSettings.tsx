import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useUserDb } from '../db/UserDbProvider';
import { forgetLearning, loadFeedback } from '../ml/brain';
import { confirmAction, showMessage } from '../utils/dialogs';

interface Summary {
  examples: number;
  picked: number;
  topThemes: string[];
}

/** Mesmas cores do painel do EKS AI. */
const EKS = { bg: '#000000', border: '#2A2620', gold: '#F5C518', text: '#F2EFE9', muted: '#9A9488' };

/**
 * O que o app aprendeu com a pessoa (só no aparelho) e o botão para apagar tudo.
 * O registro guarda temas e palavras-chave, nunca o texto inteiro das anotações.
 */
export function LearningSettings({ active = true }: { active?: boolean }) {
  const userDb = useUserDb();
  const [summary, setSummary] = useState<Summary | null>(null);

  const refresh = useCallback(async () => {
    const state = await loadFeedback(userDb).catch(() => null);
    if (!state) return;
    const picked = Object.values(state.verses).reduce((n, v) => n + v.picked, 0);
    const topThemes = Object.entries(state.themes)
      .filter(([, s]) => s.picked > 0)
      .sort((a, b) => b[1].picked - a[1].picked)
      .slice(0, 3)
      .map(([name]) => name);
    setSummary({ examples: state.examples.length, picked, topThemes });
  }, [userDb]);

  useEffect(() => {
    if (active) refresh();
  }, [active, refresh]);

  async function handleForget() {
    const ok = await confirmAction({
      title: 'Apagar o que o app aprendeu?',
      message: 'As sugestões voltam ao padrão. Suas anotações não são apagadas.',
      confirmText: 'Apagar',
    });
    if (!ok) return;
    await forgetLearning(userDb).catch(() => {});
    await refresh();
    showMessage('Pronto', 'O app esqueceu o que tinha aprendido com você.');
  }

  const empty = !summary || summary.picked === 0;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="school-outline" size={16} color={EKS.gold} />
        <Text style={styles.title}>O app aprende com você</Text>
      </View>
      <Text style={styles.text}>
        Cada versículo que você insere ensina o app a entender melhor o seu jeito de escrever. Tudo fica só no seu
        aparelho.
      </Text>
      {empty ? (
        <Text style={styles.muted}>Ainda não aprendeu nada: insira versículos das sugestões nas anotações.</Text>
      ) : (
        <>
          <Text style={styles.muted}>
            {summary.picked} {summary.picked === 1 ? 'versículo inserido' : 'versículos inseridos'} ·{' '}
            {summary.examples} {summary.examples === 1 ? 'exemplo aprendido' : 'exemplos aprendidos'}
          </Text>
          {summary.topThemes.length > 0 ? (
            <Text style={styles.muted}>Seus temas: {summary.topThemes.join(', ')}</Text>
          ) : null}
          <Pressable style={styles.button} onPress={handleForget} accessibilityRole="button">
            <Ionicons name="trash-outline" size={14} color={EKS.muted} />
            <Text style={styles.buttonText}>Apagar o que o app aprendeu</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: EKS.bg,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: EKS.border,
    padding: 16,
    gap: 8,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { fontSize: 15, fontWeight: '700', color: EKS.text },
  text: { fontSize: 13, lineHeight: 19, color: EKS.text },
  muted: { fontSize: 12, lineHeight: 18, color: EKS.muted },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: EKS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 4,
  },
  buttonText: { fontSize: 12, fontWeight: '600', color: EKS.muted },
});
