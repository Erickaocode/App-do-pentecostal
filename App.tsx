import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SermonTimerBadge } from './src/components/SermonTimerBadge';
import { BibleProvider } from './src/context/BibleContext';
import { PlanProvider } from './src/context/PlanContext';
import { ProfileProvider } from './src/context/ProfileContext';
import { SermonTimerProvider } from './src/context/SermonTimerContext';
import { UserDbProvider } from './src/db/UserDbProvider';
import { RootNavigator } from './src/navigation/RootNavigator';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { colors } from './src/theme';

const navigationRef = createNavigationContainerRef();

function LoadingScreen() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.loadingText}>Preparando a Bíblia...</Text>
    </View>
  );
}

function ThemedApp() {
  const { scheme, colors: themeColors } = useTheme();
  const navigationTheme = useMemo(
    () => ({
      ...(scheme === 'dark' ? DarkTheme : DefaultTheme),
      colors: {
        ...(scheme === 'dark' ? DarkTheme.colors : DefaultTheme.colors),
        background: themeColors.background,
        card: themeColors.surface,
        text: themeColors.textPrimary,
        border: themeColors.border,
        primary: themeColors.primary,
      },
    }),
    [scheme, themeColors]
  );

  return (
    <SermonTimerProvider>
      <NavigationContainer ref={navigationRef} theme={navigationTheme}>
        <RootNavigator />
      </NavigationContainer>
      <SermonTimerBadge
        onPress={() => {
          if (!navigationRef.isReady()) return;
          // A anotação com o cronômetro ainda aberta na aba: volta para ela. Se já foi
          // fechada, abre o editor, que tem os controles para pausar e parar o tempo.
          const tab = navigationRef.getRootState()?.routes.find((r) => r.name === 'AnotacoesTab');
          const notesState = tab?.state;
          const top = notesState?.routes[notesState.index ?? notesState.routes.length - 1];
          const nav = navigationRef as unknown as { navigate: (...args: unknown[]) => void };
          if (top?.name === 'NoteEditor') nav.navigate('AnotacoesTab');
          else nav.navigate('AnotacoesTab', { screen: 'NoteEditor', params: {}, initial: false });
        }}
      />
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    </SermonTimerProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      {/* A versão da Bíblia escolhida fica salva nos dados da pessoa, então o banco dela vem primeiro. */}
      <UserDbProvider fallback={<LoadingScreen />}>
        <BibleProvider fallback={<LoadingScreen />}>
          <ThemeProvider>
            <PlanProvider>
              <ProfileProvider>
                <ThemedApp />
              </ProfileProvider>
            </PlanProvider>
          </ThemeProvider>
        </BibleProvider>
      </UserDbProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    gap: 12,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 14,
  },
});
