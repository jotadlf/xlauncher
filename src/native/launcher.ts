import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface AppEntry {
  packageName: string;
  activity: string;
  label: string;
  isGame: boolean;
  system: boolean;
  installed?: number;
  updated?: number;
  icon?: string | null;
}

export interface EnergySnap {
  tempC?: number;
  charging?: boolean;
  level?: number;
  /** ms desde que o celular ligou */
  at: number;
  hz?: number;
  tela60: boolean;
  procs: { pid: number; name: string; ms: number }[];
}

export interface LauncherPlugin {
  listApps(opts?: { icons?: boolean }): Promise<{ apps: AppEntry[] }>;
  launch(opts: { packageName: string; activity?: string }): Promise<void>;
  appDetails(opts: { packageName: string }): Promise<void>;
  openHomeSettings(): Promise<void>;
  isDefaultHome(): Promise<{ value: boolean }>;
  /** Bateria e calor (só Android; versões antigas não têm). */
  energy?(): Promise<EnergySnap>;
  setTela60?(o: { value: boolean }): Promise<void>;
  /** Bloquear print no Estoa (o Chat Seguro bloqueia sempre). */
  printOptions?(o?: { block?: boolean }): Promise<{ block: boolean }>;
  /** Tela acesa enquanto navega no Mapa. */
  keepScreenOn?(o: { on: boolean }): Promise<void>;
  /** Papel de parede da galeria: cópia reduzida guardada no app. */
  pickWallpaper?(o: { target: 'home' | 'chat' }): Promise<{ path?: string; blurPath?: string; t?: number; cancelled?: boolean }>;
  removeWallpaper?(o: { target: 'home' | 'chat' }): Promise<void>;
  addListener(
    event: 'appsChanged',
    fn: (ev: { action: string; packageName: string | null }) => void,
  ): Promise<PluginListenerHandle>;
}

/** Versão de navegador, para testar a interface no PC com `npm run dev`. */
const webMock: LauncherPlugin = {
  async listApps() {
    const names: [string, boolean][] = [
      ['Câmera', false], ['Mensagens', false], ['Chrome', false], ['YouTube', false],
      ['Prime Video', false], ['Configurações', false], ['Minecraft', true], ['Stardew Valley', true],
      ['Xadrez', true], ['PPSSPP', true], ['Organic Maps', false], ['Kiwix', false],
    ];
    return {
      apps: names.map(([label, isGame]) => ({
        packageName: 'demo.' + label.toLowerCase().replace(/\W+/g, ''),
        activity: 'Main',
        label,
        isGame,
        system: false,
        icon: null,
      })),
    };
  },
  async launch(o) { console.info('abrir', o.packageName); },
  async appDetails(o) { console.info('detalhes', o.packageName); },
  async openHomeSettings() { console.info('config. de tela inicial'); },
  async isDefaultHome() { return { value: false }; },
  async addListener() { return { remove: async () => {} }; },
};

export const Launcher: LauncherPlugin = Capacitor.isNativePlatform()
  ? registerPlugin<LauncherPlugin>('Launcher')
  : webMock;
