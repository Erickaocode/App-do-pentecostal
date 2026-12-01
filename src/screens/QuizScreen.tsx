import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useProfile } from '../context/ProfileContext';
import { useTheme } from '../context/ThemeContext';
import type { HomeStackParamList } from '../navigation/types';
import {
  profileMessage,
  profileTags,
  scoreQuiz,
  visibleQuestions,
  type Profile,
  type QuizAnswers,
} from '../profile/quiz';
import type { ThemeColors } from '../theme';

type Props = NativeStackScreenProps<HomeStackParamList, 'Quiz'>;

/** Quiz "Sua jornada": uma pergunta por vez e, no fim, o perfil que o EKS AI vai usar. */
export function QuizScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { setProfile } = useProfile();
  const [answers, setAnswers] = useState<QuizAnswers>({});
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<Profile | null>(null);

  const questions = visibleQuestions(answers);
  const question = questions[Math.min(step, questions.length - 1)];
  const selected = answers[question.id] ?? [];
  const isLast = step >= questions.length - 1;

  function toggle(index: number) {
    const option = question.options[index];
    let next: number[];
    if (!question.multiple) {
      next = [index];
    } else if (option.exclusive) {
      next = selected.includes(index) ? [] : [index];
    } else {
      const withoutExclusive = selected.filter((i) => !question.options[i]?.exclusive);
      next = withoutExclusive.includes(index)
        ? withoutExclusive.filter((i) => i !== index)
        : [...withoutExclusive, index];
    }
    const updated = { ...answers, [question.id]: next };
    setAnswers(updated);
    // Pergunta de uma resposta só: já passa para a próxima.
    if (!question.multiple) advance(updated);
  }

  function advance(current: QuizAnswers) {
    const list = visibleQuestions(current);
    if (step >= list.length - 1) {
      const profile = scoreQuiz(current);
      setProfile(profile);
      setResult(profile);
    } else {
      setStep(step + 1);
    }
  }

  if (result) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.resultIcon}>
          <Ionicons name="leaf" size={34} color={colors.primary} />
        </View>
        <Text style={styles.resultTitle}>Sua jornada</Text>
        <View style={styles.tags}>
          {profileTags(result).map((tag) => (
            <View key={tag} style={styles.tag}>
              <Text style={styles.tagText}>{tag}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.resultText}>{profileMessage(result)}</Text>
        <Text style={styles.note}>
          Seu perfil fica só no aparelho. Você pode refazer o quiz quando quiser, na tela Início.
        </Text>
        <Pressable
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.primaryText}>Começar</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${((step + 1) / questions.length) * 100}%` }]} />
      </View>
      <Text style={styles.counter}>
        Pergunta {step + 1} de {questions.length}
      </Text>
      <Text style={styles.question}>{question.title}</Text>
      {question.hint ? <Text style={styles.hint}>{question.hint}</Text> : null}

      <View style={styles.options}>
        {question.options.map((option, index) => {
          const active = selected.includes(index);
          return (
            <Pressable
              key={option.label}
              onPress={() => toggle(index)}
              style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}
              accessibilityRole={question.multiple ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: active }}
            >
              <Ionicons
                name={
                  question.multiple
                    ? active
                      ? 'checkbox'
                      : 'square-outline'
                    : active
                      ? 'radio-button-on'
                      : 'radio-button-off'
                }
                size={20}
                color={active ? colors.surface : colors.primary}
              />
              <Text style={[styles.optionText, active && styles.optionTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.nav}>
        {step > 0 ? (
          <Pressable onPress={() => setStep(step - 1)} style={styles.back} hitSlop={8}>
            <Ionicons name="arrow-back" size={18} color={colors.primary} />
            <Text style={styles.backText}>Voltar</Text>
          </Pressable>
        ) : (
          <View />
        )}
        {question.multiple ? (
          <Pressable
            onPress={() => advance(answers)}
            disabled={selected.length === 0}
            style={({ pressed }) => [
              styles.next,
              selected.length === 0 && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.primaryText}>{isLast ? 'Ver resultado' : 'Continuar'}</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 20, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
    progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
    counter: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
    question: { fontSize: 22, lineHeight: 29, fontWeight: '800', color: colors.textPrimary },
    hint: { fontSize: 14, color: colors.textSecondary },
    options: { gap: 10, marginTop: 6 },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 15,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    optionActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    optionText: { flex: 1, fontSize: 16, lineHeight: 21, color: colors.textPrimary },
    optionTextActive: { color: colors.surface, fontWeight: '700' },
    nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
    back: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
    backText: { fontSize: 15, fontWeight: '600', color: colors.primary },
    next: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 22 },
    primary: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
      marginTop: 8,
    },
    primaryText: { fontSize: 15, fontWeight: '700', color: colors.surface },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.7 },
    resultIcon: {
      alignSelf: 'center',
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 12,
    },
    resultTitle: { fontSize: 24, fontWeight: '800', color: colors.textPrimary, textAlign: 'center' },
    tags: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
    tag: { backgroundColor: colors.surfaceAlt, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
    tagText: { fontSize: 13, fontWeight: '700', color: colors.primary },
    resultText: { fontSize: 16, lineHeight: 23, color: colors.textPrimary, textAlign: 'center' },
    note: { fontSize: 12, lineHeight: 17, color: colors.textSecondary, textAlign: 'center' },
  });
}
