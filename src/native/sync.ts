import { Capacitor, registerPlugin } from '@capacitor/core';
import { isDesktop } from '../platform';
import { desktopSync } from './desktop';

export interface SyncInfo {
  available: boolean;     // o motor veio no APK
  enabled: boolean;       // usuário ligou
  running: boolean;       // processo de pé
  wifiOnly: boolean;
  pausedNoWifi: boolean;
  /** Só carregando (bateria); versões antigas não têm */
  chargingOnly?: boolean;
  pausedNoCharge?: boolean;
  storage: boolean;       // acesso a todos os arquivos
  battery: boolean;       // fora da otimização de bateria
  notifications: boolean;
  storageRoot: string;    // ex.: /storage/emulated/0
  /** Pasta escondida "estoa-espaco": só o % livre de cada aparelho (versões antigas não têm). */
  espacoDir?: string;
}

export interface SyncPlugin {
  info(): Promise<SyncInfo>;
  setEnabled(o: { value: boolean }): Promise<void>;
  setWifiOnly(o: { value: boolean }): Promise<void>;
  setChargingOnly(o: { value: boolean }): Promise<void>;
  api(o: { method: string; path: string; body?: string; timeout?: number }): Promise<{ status: number; data: string }>;
  qr(o: { text: string }): Promise<{ dataUrl: string }>;
  scan(): Promise<{ text: string | null }>;
  openStorageSettings(): Promise<void>;
  openBatterySettings(): Promise<void>;
  requestNotifications(): Promise<void>;
  log(): Promise<{ text: string }>;
  /** path: pasta com cert.pem/key.pem/config.xml ou o config.zip do Syncthing-Fork. */
  importIdentity(o: { path: string; password?: string }): Promise<void>;
  exportIdentity(o: { path: string }): Promise<{ path: string }>;
  /** % livre deste aparelho (pior disco entre as pastas); grava "<id>_<pct>.espaco" em espacoDir. */
  space?(o: { id: string; paths: string[] }): Promise<{ pct: number }>;
}

/**
 * No navegador (npm run dev) fala com um Syncthing de verdade no PC, se
 * VITE_ST_URL e VITE_ST_KEY estiverem definidos (o Syncthing precisa
 * aceitar CORS: rode com STGUIADDRESS e use o proxy do Vite em /st).
 */
const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env ?? {};
let mockEnabled = true;
let mockWifi = false;
const webMock: SyncPlugin = {
  async info() {
    return {
      available: true, enabled: mockEnabled, running: mockEnabled && !!env.VITE_ST_KEY, wifiOnly: mockWifi,
      pausedNoWifi: false, storage: true, battery: false, notifications: true, storageRoot: env.VITE_ST_ROOT ?? '/tmp',
    };
  },
  async setEnabled(o) { mockEnabled = o.value; },
  async setWifiOnly(o) { mockWifi = o.value; },
  async setChargingOnly() {},
  async api(o) {
    if (!env.VITE_ST_KEY) return { status: 0, data: 'sem motor no navegador' };
    const r = await fetch('/st' + o.path, {
      method: o.method,
      headers: { 'X-API-Key': env.VITE_ST_KEY, 'Content-Type': 'application/json' },
      body: o.body,
    });
    return { status: r.status, data: await r.text() };
  },
  async qr() { return { dataUrl: '' }; },
  async scan() { return { text: window.prompt('ID do aparelho') }; },
  async openStorageSettings() {},
  async openBatterySettings() {},
  async requestNotifications() {},
  async log() { return { text: '(registro só no celular)' }; },
  async importIdentity() { throw new Error('só no celular'); },
  async exportIdentity() { throw new Error('só no celular'); },
};

export const Sync: SyncPlugin = Capacitor.isNativePlatform()
  ? registerPlugin<SyncPlugin>('Sync')
  : isDesktop
    ? desktopSync
    : webMock;
