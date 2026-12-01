import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';

interface Props {
  onSeePlans: () => void;
  /** Padrão: o texto do esboço. */
  title?: string;
  text?: string;
}

const OUTLINE_TITLE = 'Esboços de pregação no plano Pro';
const OUTLINE_TEXT =
  'O EKS AI monta o esboço completo a partir do seu tema: introdução, pontos com versículos, ' +
  'aplicação, conclusão e dicas para pregar.';

/** No lugar de um recurso Pro (esboço, livros), para quem ainda não é do plano Pro. */
export function ProLockedPanel({ onSeePlans, title = OUTLINE_TITLE, text = OUTLINE_TEXT }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.container}>
      <View style={styles.iconWrap}>
        <Ionicons name="diamond" size={22} color={colors.primary} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
      <Pressable
        onPress={onSeePlans}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Text style={styles.buttonText}>Conhecer o plano Pro</Text>
      </Pressable>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { alignItems: 'center', gap: 10, paddingVertical: 16, paddingHorizontal: 8 },
    iconWrap: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { fontSize: 16, fontWeight: '800', color: colors.textPrimary, textAlign: 'center' },
    text: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, textAlign: 'center' },
    button: {
      marginTop: 4,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 11,
      paddingHorizontal: 20,
    },
    buttonText: { fontSize: 14, fontWeight: '700', color: colors.surface },
    pressed: { opacity: 0.7 },
  });
}
