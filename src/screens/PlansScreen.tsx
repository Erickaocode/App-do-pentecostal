import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BillingError, paymentStatus, startPayment, type PaidPlan, type StoredLicense } from '../billing/client';
import {
  addPendingPayment,
  checkPendingPayments,
  parsePendingPayments,
  PENDING_PAYMENT_KEY,
  purchaseFor,
  type PendingPayment,
} from '../billing/license';
import { manualPaymentLink, PAYMENT_MODE } from '../billing/paymentLinks';
import { IS_VITALICIO_EDITION, usePlan, type PlanId } from '../context/PlanContext';
import { useTheme } from '../context/ThemeContext';
import { useUserDb } from '../db/UserDbProvider';
import { getSetting, setSetting } from '../db/userQueries';
import type { ThemeColors } from '../theme';
import { confirmAction } from '../utils/dialogs';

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
}

/** Planos do app. Os preços cobrados ficam na ponte (ai-proxy/license.js): mude nos dois. */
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
    tagline: 'Pague uma vez e use para sempre.',
    icon: 'infinite-outline',
    features: ['Tudo do plano Pro', 'Pagamento único, sem mensalidade', 'Novidades futuras incluídas'],
  },
];

const PLAN_NAMES: Record<PlanId, string> = { base: 'Base', premium: 'Premium', pro: 'Pro', vitalicio: 'Vitalício' };
const PLAN_RANK: Record<PaidPlan, number> = { premium: 1, pro: 2, vitalicio: 3 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function formatDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

type Notice = { tone: 'ok' | 'error'; text: string } | null;

export function PlansScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const db = useUserDb();
  const { plan: current, license, setPlan, saveLicense, activate } = usePlan();
  // Na versão de desenvolvimento, os botões trocam o plano sem pagar, para testar.
  const testMode = __DEV__ && !IS_VITALICIO_EDITION;

  const [email, setEmail] = useState('');
  const [pending, setPending] = useState<PendingPayment[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeText, setCodeText] = useState('');

  useEffect(() => {
    let cancelled = false;
    getSetting(db, PENDING_PAYMENT_KEY)
      .then((raw) => {
        if (!cancelled) setPending(parsePendingPayments(raw));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [db]);

  function keepPending(next: PendingPayment[]) {
    setPending(next);
    setSetting(db, PENDING_PAYMENT_KEY, next.length ? JSON.stringify(next) : '').catch(() => {});
  }

  /** Modo manual: abre o link fixo do plano; o código chega depois, no e-mail usado no PicPay. */
  async function handleManualBuy(planId: PaidPlan, renewing: boolean) {
    setNotice(null);
    try {
      await Linking.openURL(manualPaymentLink(planId));
      setNotice({
        tone: 'ok',
        text: renewing
          ? 'Abrimos o pagamento do PicPay. Use o mesmo e-mail da sua assinatura: assim o seu código atual ganha mais 30 dias.'
          : 'Abrimos o pagamento do PicPay. Assim que o pagamento for confirmado, você recebe o código de ativação no e-mail que usou no PicPay. Depois é só tocar em "tenho um código", aqui embaixo.',
      });
    } catch {
      setNotice({ tone: 'error', text: 'Não foi possível abrir o pagamento.' });
    }
  }

  async function handleBuy(planId: PaidPlan, code?: string) {
    if (PAYMENT_MODE === 'manual') {
      await handleManualBuy(planId, purchaseFor(planId, license).action === 'renew');
      return;
    }
    const typed = email.trim();
    if (!EMAIL.test(typed)) {
      setNotice({ tone: 'error', text: 'Digite o seu e-mail no campo acima para receber o recibo e recuperar a assinatura.' });
      return;
    }
    setBusy(planId);
    setNotice(null);
    try {
      const charge = await startPayment(planId, typed, code);
      keepPending(addPendingPayment(pending, { chargeId: charge.chargeId, claim: charge.claim, plan: planId }));
      setNotice({ tone: 'ok', text: 'Abrimos o pagamento do PicPay. Depois de pagar, volte aqui e toque em "Já paguei".' });
      await Linking.openURL(charge.checkoutUrl);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof BillingError ? error.message : 'Não foi possível abrir o pagamento.' });
    } finally {
      setBusy(null);
    }
  }

  /**
   * Confere todos os pagamentos em andamento. Devolve true se algum foi pago (a licença fica
   * guardada e a pessoa vê o código).
   */
  async function settlePending(): Promise<{ paid: boolean; remaining: PendingPayment[]; failed: boolean }> {
    const result = await checkPendingPayments(pending, (item) => paymentStatus(item.chargeId, item.claim));
    keepPending(result.remaining);
    if (result.licenses.length) {
      const best = result.licenses.reduce((a, b) => (PLAN_RANK[b.plan] > PLAN_RANK[a.plan] ? b : a));
      saveLicense(best);
      const codes = [...new Set(result.licenses.map((l: StoredLicense) => l.code))].join(', ');
      setNotice({
        tone: 'ok',
        text: `Pagamento confirmado! Seu plano ${PLAN_NAMES[best.plan]} já está ativo. Anote o código ${codes}: ele ativa o plano em outro aparelho e serve para renovar.`,
      });
    } else if (result.failed) {
      setNotice({ tone: 'error', text: 'Sem conexão para conferir o pagamento. Confira a internet e tente de novo.' });
    } else if (result.refunded.length && !result.remaining.length) {
      setNotice({ tone: 'error', text: 'O PicPay devolveu este pagamento, então o plano não foi liberado.' });
    }
    return { paid: result.licenses.length > 0, remaining: result.remaining, failed: result.failed };
  }

  async function handleCheckPayment() {
    if (!pending.length) return;
    setBusy('status');
    setNotice(null);
    try {
      const { paid, remaining, failed } = await settlePending();
      if (!paid && !failed && remaining.length) {
        setNotice({ tone: 'error', text: 'Ainda não recebemos a confirmação do PicPay. Pode levar alguns instantes: tente de novo daqui a pouco.' });
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleGiveUp() {
    const ok = await confirmAction({
      title: 'Não vai pagar?',
      message: 'Se você já pagou, toque em Cancelar e depois em "Já paguei": é ele que libera o seu plano.',
      confirmText: 'Não vou pagar',
    });
    if (!ok) return;
    setBusy('status');
    setNotice(null);
    try {
      // Confere antes de esquecer: quem pagou e tocou aqui sem querer não perde o plano.
      const { paid, failed } = await settlePending();
      if (failed) return;
      keepPending([]);
      if (!paid) setNotice({ tone: 'ok', text: 'Pagamento cancelado. Nada foi cobrado.' });
    } finally {
      setBusy(null);
    }
  }

  async function handleActivate() {
    setBusy('code');
    setNotice(null);
    try {
      const found = await activate(codeText);
      if (found) {
        setCodeOpen(false);
        setCodeText('');
        setNotice({ tone: 'ok', text: `Código ativado: plano ${PLAN_NAMES[found.plan]}.` });
      } else {
        setNotice({ tone: 'error', text: 'Código não encontrado ou vencido. Confira as letras e tente de novo.' });
      }
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof BillingError ? error.message : 'Não foi possível ativar agora.' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>Escolha o plano que acompanha o seu ministério.</Text>
      {IS_VITALICIO_EDITION ? (
        <Text style={styles.founderNote}>
          Você é Fundador Vitalício: tudo liberado, para sempre. Obrigado por apoiar o app!
        </Text>
      ) : null}
      {testMode ? (
        <Text style={styles.testNote}>Modo de teste: toque em um plano para usá-lo sem pagar.</Text>
      ) : null}

      {license ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Sua assinatura: {PLAN_NAMES[license.plan]}</Text>
          <Text style={styles.panelText}>
            {license.expiresAt
              ? `${current === 'base' ? 'Venceu' : 'Vale até'} ${formatDate(license.expiresAt)}.`
              : 'Vitalício: não vence.'}{' '}
            Código: <Text style={styles.code}>{license.code}</Text>
          </Text>
        </View>
      ) : null}

      {pending.length > 0 && !IS_VITALICIO_EDITION ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>
            {pending.length === 1
              ? `Pagamento do plano ${PLAN_NAMES[pending[0].plan]} em andamento`
              : `${pending.length} pagamentos em andamento`}
          </Text>
          <Text style={styles.panelText}>Depois de pagar no PicPay, toque em "Já paguei" para liberar o plano.</Text>
          <View style={styles.row}>
            <Pressable
              onPress={handleCheckPayment}
              disabled={busy !== null}
              style={({ pressed }) => [styles.smallButton, styles.buttonPrimary, pressed && styles.pressed]}
            >
              {busy === 'status' ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <Text style={styles.buttonTextPrimary}>Já paguei</Text>
              )}
            </Pressable>
            <Pressable
              onPress={handleGiveUp}
              disabled={busy !== null}
              style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}
            >
              <Text style={styles.buttonText}>Não vou pagar</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {!IS_VITALICIO_EDITION && !testMode && PAYMENT_MODE === 'manual' ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Como funciona</Text>
          <Text style={styles.panelText}>
            Toque em Assinar e pague no PicPay, por Pix ou cartão. Assim que o pagamento for confirmado, você recebe
            um código de ativação no e-mail que usou no PicPay. Digite o código em "tenho um código", no fim desta
            página. O app não vê os dados do seu cartão.
          </Text>
        </View>
      ) : null}

      {!IS_VITALICIO_EDITION && !testMode && PAYMENT_MODE === 'auto' ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Seu e-mail</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="voce@exemplo.com"
            placeholderTextColor={colors.textSecondary}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
          />
          <Text style={styles.hint}>
            Usado só para a assinatura. O pagamento é feito no PicPay, por Pix ou cartão: o app não vê os dados do seu
            cartão.
          </Text>
        </View>
      ) : null}

      {notice ? (
        <Text style={[styles.notice, notice.tone === 'error' ? styles.noticeError : styles.noticeOk]}>{notice.text}</Text>
      ) : null}

      {PLANS.map((plan) => {
        const isCurrent = plan.id === current;
        const paid = plan.id !== 'base';
        // A licença guardada (mesmo vencida) decide: renovar usa o mesmo código, nunca cria outro.
        const purchase = paid ? purchaseFor(plan.id as PaidPlan, license) : null;
        const renew = purchase?.action === 'renew';
        const label = testMode
          ? isCurrent
            ? 'Seu plano atual'
            : 'Usar este plano (teste)'
          : renew
            ? 'Renovar por mais 30 dias'
            : purchase?.action === 'current' || (isCurrent && !purchase)
              ? 'Seu plano atual'
              : purchase?.action === 'blocked'
                ? 'Incluído no seu plano'
                : paid
                  ? 'Assinar'
                  : 'Incluído';
        const canBuy = purchase?.action === 'renew' || purchase?.action === 'buy';
        const disabled = busy !== null || IS_VITALICIO_EDITION || (!testMode && !canBuy);
        const primary = (plan.highlight && !isCurrent) || renew;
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
              disabled={disabled}
              onPress={() =>
                testMode
                  ? setPlan(plan.id)
                  : purchase && 'code' in purchase
                    ? handleBuy(plan.id as PaidPlan, purchase.code)
                    : handleBuy(plan.id as PaidPlan)
              }
              style={({ pressed }) => [styles.button, primary && styles.buttonPrimary, pressed && styles.pressed]}
            >
              {busy === plan.id ? (
                <ActivityIndicator color={primary ? colors.surface : colors.primary} />
              ) : (
                <Text style={[styles.buttonText, primary && styles.buttonTextPrimary]}>{label}</Text>
              )}
            </Pressable>
          </View>
        );
      })}

      <View style={styles.panel}>
        {codeOpen ? (
          <>
            <Text style={styles.panelTitle}>Ativar um código</Text>
            <TextInput
              style={styles.input}
              value={codeText}
              onChangeText={setCodeText}
              placeholder="ABCD-EFGH-JKMN-PQRS"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <Pressable
              onPress={handleActivate}
              disabled={busy !== null || !codeText.trim()}
              style={({ pressed }) => [styles.button, styles.buttonPrimary, pressed && styles.pressed]}
            >
              {busy === 'code' ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <Text style={styles.buttonTextPrimary}>Ativar</Text>
              )}
            </Pressable>
          </>
        ) : (
          <Pressable onPress={() => setCodeOpen(true)} style={({ pressed }) => pressed && styles.pressed}>
            <Text style={styles.link}>
              {IS_VITALICIO_EDITION ? 'Recebi um código de convidado' : 'Já assinei em outro aparelho: tenho um código'}
            </Text>
          </Pressable>
        )}
      </View>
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
    panel: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 14,
      gap: 8,
    },
    panelTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
    panelText: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
    code: { fontWeight: '800', color: colors.textPrimary, letterSpacing: 1 },
    hint: { fontSize: 12, lineHeight: 17, color: colors.textSecondary },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 15,
      color: colors.textPrimary,
      backgroundColor: colors.background,
    },
    row: { flexDirection: 'row', gap: 10 },
    smallButton: {
      flex: 1,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 10,
      alignItems: 'center',
    },
    notice: { fontSize: 14, lineHeight: 20, borderRadius: 12, padding: 12, overflow: 'hidden' },
    noticeOk: { color: colors.primary, backgroundColor: colors.surfaceAlt },
    noticeError: { color: colors.danger, backgroundColor: colors.surfaceAlt },
    link: { fontSize: 14, fontWeight: '700', color: colors.primary, textAlign: 'center' },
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
    buttonTextPrimary: { fontSize: 14, fontWeight: '700', color: colors.surface },
    pressed: { opacity: 0.7 },
  });
}
