/**
 * Cliente da API REST do Syncthing (só o que o módulo Arquivos usa).
 * Não depende de React nem do Capacitor: recebe um "transporte".
 */

export type FolderType = 'sendreceive' | 'sendonly' | 'receiveonly';

export const FOLDER_TYPES: { id: FolderType; label: string; hint: string }[] = [
  { id: 'sendreceive', label: 'Enviar e receber', hint: 'Mudanças vão e voltam entre os aparelhos.' },
  { id: 'sendonly', label: 'Só enviar', hint: 'Este aparelho manda; mudanças dos outros são ignoradas.' },
  { id: 'receiveonly', label: 'Só receber', hint: 'Este aparelho só recebe; não manda nada.' },
];

export interface FolderDevice {
  deviceID: string;
  introducedBy?: string;
  encryptionPassword?: string;
}

/** Configuração de pasta. Os outros campos vêm do Syncthing e são mantidos. */
export interface FolderCfg {
  id: string;
  label: string;
  path: string;
  type: FolderType | 'receiveencrypted';
  devices: FolderDevice[];
  paused: boolean;
  [k: string]: unknown;
}

/** Lixeira (versionamento "trashcan" do Syncthing): dias guardados, 0 = para sempre; null = desligada. */
export function trashDays(f?: FolderCfg): number | null {
  const v = f?.versioning as { type?: string; params?: Record<string, string> } | undefined;
  if (!v || v.type !== 'trashcan') return null;
  const n = parseInt(v.params?.cleanoutDays ?? '0', 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function withTrash<T extends Record<string, unknown>>(f: T, days: number | null): T {
  const old = (f.versioning as Record<string, unknown> | undefined) ?? {};
  const versioning =
    days === null
      ? { ...old, type: '', params: {} }
      : { cleanupIntervalS: 3600, fsPath: '', fsType: 'basic', ...old, type: 'trashcan', params: { cleanoutDays: String(Math.max(0, Math.floor(days))) } };
  return { ...f, versioning };
}

/** Pasta escondida que os Estoas trocam só com o % de espaço livre de cada aparelho. */
export const ESPACO_ID = 'estoa-espaco';

export interface DeviceCfg {
  deviceID: string;
  name: string;
  addresses: string[];
  paused: boolean;
  [k: string]: unknown;
}

export interface Connection {
  connected: boolean;
  paused: boolean;
  address: string;
  type: string;
  clientVersion: string;
}

export interface FolderStatus {
  state: string;          // idle, scanning, syncing, sync-preparing, error...
  error?: string;
  globalFiles: number;
  globalBytes: number;
  localFiles: number;
  localBytes: number;
  needFiles: number;
  needBytes: number;
  inSyncFiles: number;
  receiveOnlyChangedFiles?: number;
}

export interface PendingDevice {
  deviceID: string;
  name: string;
  address: string;
  time: string;
}

export interface PendingFolder {
  id: string;
  label: string;
  offeredBy: { deviceID: string; time: string }[];
}

export type Transport = (method: string, path: string, body?: unknown) => Promise<{ status: number; data: string }>;

export class SyncApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function makeApi(t: Transport) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await t(method, path, body);
    if (r.status === 0) throw new SyncApiError(0, 'O motor ainda não respondeu.');
    if (r.status >= 400) throw new SyncApiError(r.status, (r.data || '').trim() || `erro ${r.status}`);
    if (!r.data) return undefined as T;
    try {
      return JSON.parse(r.data) as T;
    } catch {
      return r.data as T;
    }
  }
  const enc = encodeURIComponent;

  const api = {
    health: () => call<{ status: string }>('GET', '/rest/noauth/health'),
    myId: async () => (await call<{ myID: string }>('GET', '/rest/system/status')).myID,
    version: async () => (await call<{ version: string }>('GET', '/rest/system/version')).version,

    folders: () => call<FolderCfg[]>('GET', '/rest/config/folders'),
    devices: () => call<DeviceCfg[]>('GET', '/rest/config/devices'),
    connections: async () =>
      (await call<{ connections: Record<string, Connection> }>('GET', '/rest/system/connections')).connections,
    folderStatus: (id: string) => call<FolderStatus>('GET', `/rest/db/status?folder=${enc(id)}`),
    scan: (id: string) => call<void>('POST', `/rest/db/scan?folder=${enc(id)}`),

    /** Confere e normaliza um ID de aparelho (aceita com ou sem traços). */
    checkDeviceId: async (raw: string) => {
      const r = await call<{ id?: string; error?: string }>('GET', `/rest/svc/deviceid?id=${enc(raw.trim())}`);
      if (!r.id) throw new SyncApiError(400, 'ID de aparelho inválido.');
      return r.id;
    },

    addDevice: async (deviceID: string, name: string) => {
      const base = await call<DeviceCfg>('GET', '/rest/config/defaults/device');
      const dev: DeviceCfg = { ...base, deviceID, name: name.trim(), addresses: ['dynamic'], paused: false };
      await call('POST', '/rest/config/devices', dev);
      return dev;
    },
    saveDevice: (d: DeviceCfg) => call<void>('PUT', `/rest/config/devices/${enc(d.deviceID)}`, d),
    removeDevice: (id: string) => call<void>('DELETE', `/rest/config/devices/${enc(id)}`),

    addFolder: async (f: { id: string; label: string; path: string; type: FolderType; devices: string[]; trash?: number | null }) => {
      const base = await call<FolderCfg>('GET', '/rest/config/defaults/folder');
      const cfg: FolderCfg = withTrash({
        ...base,
        id: f.id,
        label: f.label.trim(),
        path: f.path,
        type: f.type,
        devices: f.devices.map((deviceID) => ({ deviceID, introducedBy: '', encryptionPassword: '' })),
        paused: false,
        // no Android o sistema de arquivos não guarda permissões Unix
        ignorePerms: true,
      }, f.trash ?? null);
      await call('POST', '/rest/config/folders', cfg);
      return cfg;
    },
    saveFolder: (f: FolderCfg) => call<void>('PUT', `/rest/config/folders/${enc(f.id)}`, f),
    removeFolder: (id: string) => call<void>('DELETE', `/rest/config/folders/${enc(id)}`),

    pendingDevices: async (): Promise<PendingDevice[]> => {
      const r = (await call<Record<string, { name: string; address: string; time: string }>>('GET', '/rest/cluster/pending/devices')) ?? {};
      return Object.entries(r).map(([deviceID, v]) => ({ deviceID, ...v }));
    },
    pendingFolders: async (): Promise<PendingFolder[]> => {
      const r =
        (await call<Record<string, { offeredBy: Record<string, { time: string; label: string }> }>>('GET', '/rest/cluster/pending/folders')) ?? {};
      return Object.entries(r).map(([id, v]) => {
        const offers = Object.entries(v.offeredBy ?? {});
        return {
          id,
          label: offers.map(([, o]) => o.label).find(Boolean) ?? id,
          offeredBy: offers.map(([deviceID, o]) => ({ deviceID, time: o.time })),
        };
      });
    },
    dismissDevice: (id: string) => call<void>('DELETE', `/rest/cluster/pending/devices?device=${enc(id)}`),
    dismissFolder: (folder: string, device?: string) =>
      call<void>('DELETE', `/rest/cluster/pending/folders?folder=${enc(folder)}${device ? `&device=${enc(device)}` : ''}`),

    /** % livre de cada aparelho, lido dos nomes "<ID>_<pct>.espaco" da pasta escondida. */
    espaco: async (): Promise<Record<string, number>> => {
      const r = (await call<{ name: string }[]>('GET', `/rest/db/browse?folder=${ESPACO_ID}&levels=0`)) ?? [];
      const out: Record<string, number> = {};
      for (const e of Array.isArray(r) ? r : []) {
        const m = /^([A-Z0-9-]+)_(\d{1,3})\.espaco$/.exec(e?.name ?? '');
        if (m) out[m[1]] = Math.min(100, parseInt(m[2], 10));
      }
      return out;
    },

    /** Subpastas de um caminho (para o seletor de pasta). */
    browse: async (path: string) => {
      const dir = path.endsWith('/') ? path : path + '/';
      const r = (await call<string[]>('GET', `/rest/system/browse?current=${enc(dir)}`)) ?? [];
      return r.filter((p) => p.startsWith(dir) && p !== dir);
    },
  };
  return api;
}

export type SyncApi = ReturnType<typeof makeApi>;

/** ID de pasta no estilo do Syncthing: abcde-fghij. */
export function newFolderId() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const pick = () => Array.from({ length: 5 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
  return `${pick()}-${pick()}`;
}

export const shortId = (id: string) => id.slice(0, 7);

export function formatBytes(n: number) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0).replace('.', ',')} ${u[i]}`;
}

export function stateLabel(s: FolderStatus | undefined, paused: boolean) {
  if (paused) return 'Pausada';
  if (!s) return '…';
  if (s.state === 'error') return 'Erro';
  if (s.state === 'scanning' || s.state === 'scan-waiting') return 'Verificando';
  if (s.state === 'syncing' || s.state === 'sync-preparing' || s.state === 'sync-waiting') return 'Sincronizando';
  if (s.needFiles > 0) return `Faltam ${s.needFiles} arquivos`;
  return 'Em dia';
}
