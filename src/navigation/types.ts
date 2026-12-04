import type { NavigatorScreenParams } from '@react-navigation/native';

export type HomeStackParamList = {
  Home: undefined;
  FavoritesList: undefined;
  Quiz: undefined;
};

export type BibleStackParamList = {
  Books: undefined;
  Reading: { bookAbbrev: string; bookName: string; chapter: number; focusVerse?: number };
  Search: undefined;
};

export type NotesStackParamList = {
  NotesList: undefined;
  NoteEditor: {
    noteId?: number;
    /** Identifica uma nota nova: assim ela nunca reaproveita um editor já aberto. */
    draftKey?: string;
    prefill?: {
      bookAbbrev: string;
      bookName: string;
      chapter: number;
      verse: number;
      text: string;
    };
  };
};

export type PlansStackParamList = {
  Plans: undefined;
};

export type RootTabParamList = {
  InicioTab: NavigatorScreenParams<HomeStackParamList>;
  BibliaTab: NavigatorScreenParams<BibleStackParamList>;
  AnotacoesTab: NavigatorScreenParams<NotesStackParamList>;
  AssinaturasTab: NavigatorScreenParams<PlansStackParamList>;
};
