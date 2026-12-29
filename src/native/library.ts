import { Capacitor, registerPlugin } from '@capacitor/core';
import { isDesktop } from '../platform';
import { desktopLibrary } from './desktop';

/** Um arquivo ZIM aberto na Biblioteca. */
export interface ZimBook {
  id: string;
  title: string;
  description: string;
  language: string;
  name: string;
  flavour: string;
  category: string;
  tags: string;
  creator: string;
  publisher: string;
  date: string;
  fileName: string;
  articles: number;
  media: number;
  size: number;
  fulltext: boolean;
  favicon?: string | null;
  source: 'app' | 'folder' | 'file';
  sourceLabel: string;
  deletable: boolean;
}

export interface LibrarySource {
  key: string;
  type: 'folder' | 'file';
  label: string;
}

export interface Hit {
  title: string;
  path: string;
  snippet?: string;
}

export interface DownloadItem {
  id: number;
  title: string;
  fileName: string;
  status: 'pending' | 'running' | 'paused' | 'done' | 'failed';
  done: number;
  total: number;
}

/**
 * Ponte da Biblioteca. No Android é o plugin nativo (libkiwix).
 * No PC é src-tauri/src/library.rs (kiwix-serve), com a mesma interface e a mesma tela.
 */
export interface LibraryBackend {
  list(): Promise<{ books: ZimBook[]; origin: string }>;
  sources(): Promise<{ sources: LibrarySource[]; appDir: string; free: number }>;
  addFolder(): Promise<{ added: boolean }>;
  addFile(): Promise<{ added: boolean }>;
  removeSource(o: { key: string }): Promise<void>;
  deleteBook(o: { id: string }): Promise<{ deleted: boolean }>;
  suggest(o: { id: string; text: string; limit?: number }): Promise<{ results: Hit[] }>;
  search(o: { id: string; text: string; start?: number; count?: number }): Promise<{ total: number; results: Hit[] }>;
  random(o: { id: string }): Promise<{ path: string }>;
  catalog(o: { query: string }): Promise<{ xml: string; base: string }>;
  download(o: { url: string; title: string; metered?: boolean }): Promise<{ id: number }>;
  downloads(): Promise<{ items: DownloadItem[] }>;
  cancelDownload(o: { id: number }): Promise<void>;
}

/** Versão de navegador (npm run dev): sem livros, só para ver a tela. */
const webMock: LibraryBackend = {
  async list() { return { books: [], origin: 'about:blank#' }; },
  async sources() { return { sources: [], appDir: '/demo/zim', free: 32e9 }; },
  async addFolder() { return { added: false }; },
  async addFile() { return { added: false }; },
  async removeSource() {},
  async deleteBook() { return { deleted: false }; },
  async suggest() { return { results: [] }; },
  async search() { return { total: 0, results: [] }; },
  async random() { return { path: '' }; },
  async catalog() { throw new Error('O catálogo só funciona no celular.'); },
  async download() { throw new Error('Só no celular.'); },
  async downloads() { return { items: [] }; },
  async cancelDownload() {},
};

export const Library: LibraryBackend = Capacitor.isNativePlatform()
  ? registerPlugin<LibraryBackend>('Library')
  : isDesktop
    ? desktopLibrary
    : webMock;

/** Monta a URL de uma página do livro (cada parte do caminho codificada). */
export function pageUrl(origin: string, id: string, path = ''): string {
  return `${origin}/${id}/${path.split('/').map(encodeURIComponent).join('/')}`;
}
