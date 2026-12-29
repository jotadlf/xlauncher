import { Capacitor, registerPlugin } from '@capacitor/core';
import { isDesktop } from '../platform';
import { desktopStock } from './desktop';

export interface StockFile {
  name: string;
  text: string;
}

/** Arquivos do Estoque na pasta que o motor de sincronização compartilha. */
export interface StockPlugin {
  /** Caminho da pasta (Android/data/com.atx.estoa/files/estoque). */
  dir(): Promise<{ path: string }>;
  /** Todos os estoque-*.json da pasta (este aparelho e os outros). */
  readAll(): Promise<{ files: StockFile[] }>;
  /** Grava estoque-<aparelho>.json de uma vez (arquivo temporário + troca). */
  write(o: { name: string; text: string }): Promise<void>;
}

/** No navegador: sem pasta, fica só no localStorage. */
const none: StockPlugin = {
  async dir() { return { path: '' }; },
  async readAll() { return { files: [] }; },
  async write() {},
};

/** No PC: pasta ~/.local/share/com.atx.estoa/estoque (src-tauri/src/stock.rs). */
export const Stock: StockPlugin = Capacitor.isNativePlatform() ? registerPlugin<StockPlugin>('Stock') : isDesktop ? desktopStock : none;
export const stockFilesAvailable = Capacitor.isNativePlatform() || isDesktop;
