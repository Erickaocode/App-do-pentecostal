import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { IS_VITALICIO_EDITION, usePlan, type PlanId } from '../context/PlanContext';
import { useTheme } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';

interface Plan {
  id: PlanId;
  name: string;
  price: string;
  tagline: string;
  icon: keyof typeof Ionicons.glyphMap;
  features: string[];
  highlight?: boolean;
  /** Selo no canto do cartão. */
  badge?: { text: string; tone: 'primary' | 'accent' };
  /** Ainda sem cobrança: o botão mostra "Em breve" fora do modo de teste. */
  comingSoon?: boolean;
}

/** Planos do app. Preços e recursos ainda são provisórios: ajuste aqui. */
const PLANS: Plan[] = [
  {
    id: 'base',
    name: 'Base',
    price: 'Gratuito',
    tagline: 'Para ler, anotar e guardar versículos.',
    icon: 'leaf-outline',
    features: ['Bíblia completa, sem internet', 'Anotações', 'Favoritos'],
  },
  {
    id: 'premium',
    name: 'Premium',
    price: 'R$ 19,90/mês',
    comingSoon: true,
    tagline: 'Para quem prega toda semana.',
    icon: 'star-outline',
    highlight: true,
    badge: { text: 'Mais escolhido', tone: 'primary' },
    features: [
      'Tudo do plano Base',
      'Sugestões de versículos do EKS AI',
      '6 sugestões por dia na nuvem',
      'Cronômetro de pregação',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 'R$ 49,90/mês',
    comingSoon: true,
    tagline: 'Para pastores e ministérios.',
    icon: 'diamond-outline',
    features: [
      'Tudo do plano Premium',
      'Sugestões do EKS AI sem limite',
      'Esboços de pregação do EKS AI',
      'EKS AI no seu estilo de pregar',
      'Resumo de livros em PDF pelo EKS AI',
      'Integração com o Holyrics',
      'Suporte prioritário',
    ],
  },
  {
    id: 'vitalicio',
    name: 'Vitalício',
    price: 'R$ 497',
    badge: { text: 'Oferta de Fundador', tone: 'accent' },
    comingSoon: true,
    tagline: 'Pague uma vez e use para sempre.',
    icon: 'infinite-outline',
    features: [
      'Tudo do plano Pro',
      'Pagamento único, sem mensalidade',
      'Novidades futuras incluídas',
    ],
  },
];

export function PlansScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { plan: current, setPlan } = usePlan();
  // Ainda não há cobrança: na versão de desenvolvimento, os botões trocam o plano para testar.
  const testMode = __DEV__ && !IS_VITALICIO_EDITION;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.intro}>Escolha o plano que acompanha o seu ministério.</Text>
      {IS_VITALICIO_EDITION ? (
        <Text style={styles.founderNote}>
          Você é Fundador Vitalício: tudo liberado, para sempre. Obrigado por apoiar o app!
        </Text>
      ) : null}
      {testMode ? (
        <Text style={styles.testNote}>Modo de teste: toque em um plano para usá-lo sem pagar.</Text>
      ) : null}

      {PLANS.map((plan) => {
        const isCurrent = plan.id === current;
        return (
          <View key={plan.id} style={[styles.card, plan.highlight && styles.cardHighlight]}>
            {plan.badge ? (
              <View style={[styles.badge, plan.badge.tone === 'accent' && styles.badgeAccent]}>
                <Text style={styles.badgeText}>{plan.badge.text}</Text>
              </View>
            ) : null}

            <View style={styles.header}>
              <View style={styles.iconWrap}>
                <Ionicons name={plan.icon} size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{plan.name}</Text>
                <Text style={styles.tagline}>{plan.tagline}</Text>
              </View>
              <Text style={styles.price}>{plan.price}</Text>
            </View>

            <View style={styles.features}>
              {plan.features.map((feature) => (
                <View key={feature} style={styles.feature}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                  <Text style={styles.featureText}>{feature}</Text>
                </View>
              ))}
            </View>

            <Pressable
              disabled={isCurrent || (!testMode && plan.comingSoon)}
              onPress={() => setPlan(plan.id as PlanId)}
              style={({ pressed }) => [
                styles.button,
                plan.highlight && !isCurrent && styles.buttonPrimary,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[styles.buttonText, plan.highlight && !isCurrent && styles.buttonTextPrimary]}
              >
                {isCurrent
                  ? 'Seu plano atual'
                  : testMode
                    ? 'Usar este plano (teste)'
                    : plan.comingSoon
                      ? 'Em breve'
                      : 'Assinar'}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, gap: 14, paddingBottom: 32 },
    intro: { fontSize: 15, lineHeight: 21, color: colors.textSecondary },
    testNote: {
      fontSize: 12,
      color: colors.accent,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 10,
      padding: 10,
      overflow: 'hidden',
    },
    founderNote: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '700',
      color: colors.primary,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 12,
      padding: 12,
      overflow: 'hidden',
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      gap: 14,
    },
    cardHighlight: { borderColor: colors.primary, borderWidth: 2 },
    badge: {
      position: 'absolute',
      top: -11,
      right: 16,
      backgroundColor: colors.primary,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 3,
    },
    badgeAccent: { backgroundColor: colors.accent },
    badgeText: { fontSize: 11, fontWeight: '800', color: colors.surface },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    iconWrap: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    name: { fontSize: 18, fontWeight: '800', color: colors.textPrimary },
    tagline: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
    price: { fontSize: 15, fontWeight: '800', color: colors.primary },
    features: { gap: 8 },
    feature: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    featureText: { flex: 1, fontSize: 14, color: colors.textPrimary },
    button: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 11,
      alignItems: 'center',
    },
    buttonPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
    buttonText: { fontSize: 14, fontWeight: '700', color: colors.textSecondary },
    buttonTextPrimary: { color: colors.surface },
    pressed: { opacity: 0.7 },
  });
}
