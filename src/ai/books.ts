import type { DocumentPickerAsset } from 'expo-document-picker';
import { File, UploadType } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import { getSetting, setSetting } from '../db/userQueries';
import { escapeHtml } from '../utils/noteFormat';
import { AiError, CLOUD_AI_URL } from './engine';

/**
 * Livros em PDF no EKS AI: a pessoa envia um livro (de esboços, teologia, devocional...)
 * e pede um resumo ou o que ele ensina sobre um tema. O PDF vai pela ponte para o Gemini,
 * que lê o arquivo inteiro. Lá ele some sozinho em 48 horas (ou quando a pessoa tira o livro).
 */

const BOOK_KEY = 'ai_pdf_book';
const CONSENT_KEY = 'ai_pdf_consent';
const ASK_TIMEOUT_MS = 120_000;
/** Limite do Gemini para PDF. */
export const MAX_BOOK_BYTES = 50 * 1024 * 1024;

export interface BookFile {
  /** Nome do arquivo no Gemini (ex.: "files/abc123"). */
  file: string;
  /** Nome que a pessoa vê (ex.: "Esboços de sermões.pdf"). */
  title: string;
  /** Quando o Gemini apaga o arquivo (ISO). */
  expiresAt: string | null;
}

const base = () => CLOUD_AI_URL.replace(/\/+$/, '');

/** O livro enviado por último, se ainda não expirou. */
export async function loadSavedBook(db: SQLiteDatabase): Promise<BookFile | null> {
  const raw = await getSetting(db, BOOK_KEY).catch(() => null);
  if (!raw) return null;
  try {
    const book = JSON.parse(raw) as BookFile;
    if (!book.file) return null;
    // Uma folga de 10 minutos antes do prazo do Google.
    if (book.expiresAt && Date.parse(book.expiresAt) - Date.now() < 10 * 60_000) return null;
    return book;
  } catch {
    return null;
  }
}

export function saveBook(db: SQLiteDatabase, book: BookFile | null): Promise<void> {
  return setSetting(db, BOOK_KEY, book ? JSON.stringify(book) : '');
}

export async function hasBookConsent(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, CONSENT_KEY)) === 'yes';
}

export function saveBookConsent(db: SQLiteDatabase): Promise<void> {
  return setSetting(db, CONSENT_KEY, 'yes');
}

function parseReply(status: number, body: string): { file?: string; expiresAt?: string | null; content?: string } {
  let data: { file?: string; expiresAt?: string | null; content?: string; error?: string } | null = null;
  try {
    data = JSON.parse(body);
  } catch {}
  if (status < 200 || status >= 300) {
    throw new AiError(data?.error || `O EKS AI respondeu com erro (${status}).`);
  }
  return data ?? {};
}

/** Envia o PDF escolhido para a ponte e devolve o livro pronto para perguntas. */
export async function uploadBook(asset: DocumentPickerAsset): Promise<BookFile> {
  if (asset.size && asset.size > MAX_BOOK_BYTES) {
    throw new AiError('O PDF passa de 50 MB. Tente uma versão menor do livro.');
  }
  const headers = {
    'Content-Type': 'application/pdf',
    'X-File-Name': encodeURIComponent(asset.name || 'livro.pdf'),
  };
  let status: number;
  let body: string;
  try {
    if (Platform.OS === 'web') {
      // No navegador (iPhone e computador) o seletor devolve o próprio arquivo.
      const res = await fetch(`${base()}/pdf`, {
        method: 'POST',
        headers,
        body: asset.file ?? (await (await fetch(asset.uri)).blob()),
      });
      status = res.status;
      body = await res.text();
    } else {
      const result = await new File(asset.uri).upload(`${base()}/pdf`, {
        httpMethod: 'POST',
        uploadType: UploadType.BINARY_CONTENT,
        headers,
      });
      status = result.status;
      body = result.body;
    }
  } catch {
    throw new AiError('Não foi possível enviar o PDF. Confira a internet.');
  }
  const data = parseReply(status, body);
  if (!data.file) throw new AiError('O EKS AI não recebeu o livro. Tente de novo.');
  return { file: data.file, title: asset.name || 'Livro', expiresAt: data.expiresAt ?? null };
}

/** O livro sumiu do Gemini (passou de 48 horas): é preciso enviar de novo. */
export class BookExpiredError extends AiError {}

const SYSTEM_PROMPT = [
  'Você é o EKS AI, assistente de estudo bíblico e de pregação do App do Pentecostal.',
  'A pessoa anexou um livro em PDF (pode ser de esboços de sermões, teologia, devocional, história da igreja ou a própria Bíblia).',
  'Responda em português do Brasil, com base no conteúdo desse livro.',
  'Sempre que der, indique a página de onde tirou a ideia, assim: (p. 42).',
  'Se o livro não tratar do assunto pedido, diga isso com clareza e não invente; pode sugerir o tema mais próximo que o livro traz.',
  'Não copie trechos longos: explique com suas palavras e cite no máximo frases curtas.',
  'Formato: texto simples. Use "## " no começo da linha para títulos de seção e "- " para tópicos.',
  'Não use **, tabelas nem outros símbolos de markdown.',
].join('\n');

export type BookRequest = { kind: 'summary' } | { kind: 'topic'; topic: string };

function buildPrompt(req: BookRequest): string {
  if (req.kind === 'summary') {
    return [
      'Faça um resumo deste livro para quem vai estudar e pregar:',
      '## Visão geral — o objetivo do autor e a ideia central.',
      '## Principais temas — os assuntos mais importantes, cada um em um tópico, com as páginas.',
      '## Para a pregação — os esboços ou ensinos que mais rendem uma mensagem, com o texto bíblico usado.',
    ].join('\n');
  }
  return [
    `O que este livro traz sobre: "${req.topic}"?`,
    'Reúna os trechos, esboços e ensinos relacionados a esse tema, com as páginas e os textos bíblicos citados pelo autor.',
    'Termine com uma seção "## Para a pregação" com 2 a 4 tópicos de como usar isso numa mensagem.',
  ].join('\n');
}

/** Pergunta ao EKS AI sobre o livro enviado. */
export async function askBook(book: BookFile, req: BookRequest): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASK_TIMEOUT_MS);
  try {
    const res = await fetch(`${base()}/pdf/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: book.file, system: SYSTEM_PROMPT, prompt: buildPrompt(req) }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as
      | { content?: string; error?: string; expired?: boolean }
      | null;
    if (data?.expired) throw new BookExpiredError(data.error || 'O livro expirou. Envie o PDF de novo.');
    if (!res.ok) throw new AiError(data?.error || `O EKS AI respondeu com erro (${res.status}).`);
    return data?.content?.trim() ?? '';
  } catch (error) {
    if (error instanceof AiError) throw error;
    if ((error as Error)?.name === 'AbortError') {
      throw new AiError('O EKS AI demorou demais lendo o livro. Tente de novo.');
    }
    throw new AiError('Sem conexão com o EKS AI. Confira a internet.');
  } finally {
    clearTimeout(timer);
  }
}

/** Apaga o livro do Gemini antes das 48 horas (sem esperar resposta). */
export function deleteBook(book: BookFile): void {
  fetch(`${base()}/pdf/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file: book.file }),
  }).catch(() => {});
}

export type AnswerBlock = { type: 'heading' | 'bullet' | 'paragraph'; text: string };

/** Quebra a resposta em títulos ("## "), tópicos ("- ") e parágrafos. */
export function answerBlocks(text: string): AnswerBlock[] {
  return text
    .split('\n')
    .map((line) => line.trim().replace(/\*\*/g, ''))
    .filter(Boolean)
    .map((line): AnswerBlock => {
      if (/^#{1,6}\s+/.test(line)) return { type: 'heading', text: line.replace(/^#{1,6}\s+/, '') };
      if (/^[-•*]\s+/.test(line)) return { type: 'bullet', text: line.replace(/^[-•*]\s+/, '') };
      return { type: 'paragraph', text: line };
    });
}

/** HTML para inserir a resposta na anotação. */
export function answerToHtml(title: string, text: string): string {
  const parts: string[] = [`<h2>${escapeHtml(title)}</h2>`];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) parts.push(`<ul>${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`);
    bullets = [];
  };
  for (const block of answerBlocks(text)) {
    if (block.type === 'bullet') {
      bullets.push(block.text);
      continue;
    }
    flush();
    parts.push(block.type === 'heading' ? `<h3>${escapeHtml(block.text)}</h3>` : `<div>${escapeHtml(block.text)}</div>`);
  }
  flush();
  parts.push('<div><i>Resumo do livro gerado pelo EKS AI</i></div>');
  return parts.join('');
}
