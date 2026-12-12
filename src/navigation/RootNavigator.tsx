import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VersionPicker } from '../components/VersionPicker';
import { BooksScreen } from '../screens/BooksScreen';
import { FavoritesListScreen } from '../screens/FavoritesListScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { NoteEditorScreen } from '../screens/NoteEditorScreen';
import { NotesListScreen } from '../screens/NotesListScreen';
import { PlansScreen } from '../screens/PlansScreen';
import { QuizScreen } from '../screens/QuizScreen';
import { ReadingScreen } from '../screens/ReadingScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { useTheme } from '../context/ThemeContext';
import { useKeyboardOpen } from '../hooks/useKeyboardInset';
import type {
  BibleStackParamList,
  HomeStackParamList,
  NotesStackParamList,
  PlansStackParamList,
  RootTabParamList,
} from './types';

const HomeStack = createNativeStackNavigator<HomeStackParamList>();
const BibleStack = createNativeStackNavigator<BibleStackParamList>();
const NotesStack = createNativeStackNavigator<NotesStackParamList>();
const PlansStack = createNativeStackNavigator<PlansStackParamList>();
const Tab = createBottomTabNavigator<RootTabParamList>();

/** Opções de cabeçalho compartilhadas pelas pilhas, recriadas só quando o tema muda. */
function useStackScreenOptions() {
  const { colors } = useTheme();
  return useMemo(
    () => ({
      // Cabeçalho no mesmo creme do fundo, sem linha: a tela fica de uma peça só.
      headerStyle: { backgroundColor: colors.background },
      headerShadowVisible: false,
      headerTintColor: colors.textPrimary,
      headerTitleStyle: { fontWeight: '800' as const, fontSize: 20 },
      contentStyle: { backgroundColor: colors.background },
    }),
    [colors]
  );
}

const renderVersionPicker = () => <VersionPicker />;

/** Ícone da aba: a ativa ganha o ícone cheio dentro de uma pílula; as outras, só o contorno. */
function TabIcon({
  name,
  focused,
  color,
}: {
  name: 'home' | 'book' | 'document-text' | 'diamond';
  focused: boolean;
  color: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 52,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? colors.surfaceAlt : 'transparent',
      }}
    >
      <Ionicons name={focused ? name : (`${name}-outline` as const)} color={color} size={22} />
    </View>
  );
}

function HomeStackNavigator() {
  const stackScreenOptions = useStackScreenOptions();
  return (
    <HomeStack.Navigator screenOptions={stackScreenOptions}>
      <HomeStack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
      <HomeStack.Screen
        name="FavoritesList"
        component={FavoritesListScreen}
        options={{ title: 'Favoritos' }}
      />
      <HomeStack.Screen name="Quiz" component={QuizScreen} options={{ title: 'Sua jornada' }} />
    </HomeStack.Navigator>
  );
}

function BibleStackNavigator() {
  const stackScreenOptions = useStackScreenOptions();
  return (
    <BibleStack.Navigator screenOptions={stackScreenOptions}>
      <BibleStack.Screen
        name="Books"
        component={BooksScreen}
        options={{ title: 'Bíblia', headerRight: renderVersionPicker }}
      />
      <BibleStack.Screen
        name="Reading"
        component={ReadingScreen}
        options={{ headerRight: renderVersionPicker }}
      />
      <BibleStack.Screen name="Search" component={SearchScreen} options={{ title: 'Buscar' }} />
    </BibleStack.Navigator>
  );
}

function NotesStackNavigator() {
  const stackScreenOptions = useStackScreenOptions();
  return (
    <NotesStack.Navigator screenOptions={stackScreenOptions}>
      <NotesStack.Screen
        name="NotesList"
        component={NotesListScreen}
        options={{ title: 'Anotações' }}
      />
      <NotesStack.Screen
        name="NoteEditor"
        component={NoteEditorScreen}
        // Cada nota (ou rascunho novo) tem seu próprio editor; sem isso, abrir uma nota
        // nova com outra já aberta trocaria só os parâmetros e escreveria na nota antiga.
        getId={({ params }) =>
          params?.noteId ? `nota-${params.noteId}` : params?.draftKey
        }
      />
    </NotesStack.Navigator>
  );
}

function PlansStackNavigator() {
  const stackScreenOptions = useStackScreenOptions();
  return (
    <PlansStack.Navigator screenOptions={stackScreenOptions}>
      <PlansStack.Screen name="Plans" component={PlansScreen} options={{ title: 'Assinaturas' }} />
    </PlansStack.Navigator>
  );
}

export function RootNavigator() {
  const { colors } = useTheme();
  // Com o teclado aberto, as abas saem da frente: o espaço fica para o que se escreve.
  const keyboardOpen = useKeyboardOpen();
  const insets = useSafeAreaInsets();
  const tabScreenOptions = useMemo(
    () => ({
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.textSecondary,
      tabBarHideOnKeyboard: true,
      // Altura fixa com folga: na web os nomes das abas ficavam cortados embaixo.
      tabBarStyle: keyboardOpen
        ? { display: 'none' as const }
        : {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            height: 70 + insets.bottom,
            paddingTop: 8,
            paddingBottom: 8 + insets.bottom,
          },
      tabBarLabelStyle: { fontSize: 11, lineHeight: 15, fontWeight: '600' as const, marginTop: 4, flexShrink: 0 },
    }),
    [colors, keyboardOpen, insets.bottom]
  );

  return (
    <Tab.Navigator screenOptions={tabScreenOptions}>
      <Tab.Screen
        name="InicioTab"
        component={HomeStackNavigator}
        options={{
          title: 'Início',
          tabBarIcon: ({ color, focused }) => <TabIcon name="home" color={color} focused={focused} />,
        }}
      />
      <Tab.Screen
        name="BibliaTab"
        component={BibleStackNavigator}
        options={{
          title: 'Bíblia',
          tabBarIcon: ({ color, focused }) => <TabIcon name="book" color={color} focused={focused} />,
        }}
      />
      <Tab.Screen
        name="AnotacoesTab"
        component={NotesStackNavigator}
        options={({ route }) => ({
          title: 'Anotações',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="document-text" color={color} focused={focused} />
          ),
          // Dentro da anotação a barra de abas sai: a tela fica toda para escrever.
          ...(getFocusedRouteNameFromRoute(route) === 'NoteEditor'
            ? { tabBarStyle: { display: 'none' as const } }
            : null),
        })}
      />
      <Tab.Screen
        name="AssinaturasTab"
        component={PlansStackNavigator}
        options={{
          title: 'Assinaturas',
          tabBarIcon: ({ color, focused }) => <TabIcon name="diamond" color={color} focused={focused} />,
        }}
      />
    </Tab.Navigator>
  );
}
