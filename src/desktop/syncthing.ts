import { invoke } from '@tauri-apps/api/core';

/** Ponte para a API REST do Syncthing que já roda no PC (127.0.0.1). */

export type FolderType = 'sendreceive' | 'sendonly' | 'receiveonly' | 'receiveencrypted';

export interface Versioning {
  type: '' | 'trashcan' | 'simple' | 'staggered' | 'external';
  params: Record<string, string>;
  [k: string]: unknown;
}

export interface Folder {
  id: string;
  label: string;
  path: string;
  type: FolderType;
  paused: boolean;
  devices: { deviceID: string; [k: string]: unknown }[];
  versioning: Versioning;
  [k: string]: unknown;
}

export interface Device {
  deviceID: string;
  name: string;
  paused: boolean;
  [k: string]: unknown;
}

export interface FolderStatus {
  state: string;
  globalBytes: number;
  inSyncBytes: number;
  needBytes: number;
  needFiles: number;
  globalFiles: number;
  errors: number;
  pullErrors: number;
  stateChanged?: string;
}

export interface PendingFolder {
  offeredBy: Record<string, { label: string; time: string }>;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const txt = await invoke<string>('st_call', {
    method,
    path,
    body: body === undefined ? null : JSON.stringify(body),
  });
  return (txt ? JSON.parse(txt) : null) as T;
}

const enc = encodeURIComponent;

export const st = {
  info: () => invoke<{ address: string; config: string }>('st_info'),
  status: () => call<{ myID: string }>('GET', '/rest/system/status'),
  version: () => call<{ version: string }>('GET', '/rest/system/version'),

  folders: () => call<Folder[]>('GET', '/rest/config/folders'),
  folderStatus: (id: string) => call<FolderStatus>('GET', `/rest/db/status?folder=${enc(id)}`),
  patchFolder: (id: string, p: Partial<Folder>) => call('PATCH', `/rest/config/folders/${enc(id)}`, p),
  deleteFolder: (id: string) => call('DELETE', `/rest/config/folders/${enc(id)}`),
  scan: (id: string) => call('POST', `/rest/db/scan?folder=${enc(id)}`),
  async addFolder(f: { id: string; label: string; path: string; type: FolderType; devices: string[] }) {
    const base = await call<Folder>('GET', '/rest/config/defaults/folder');
    const folder: Folder = {
      ...base,
      id: f.id,
      label: f.label,
      path: f.path,
      type: f.type,
      paused: false,
      devices: f.devices.map((deviceID) => ({ deviceID })),
    };
    return call('POST', '/rest/config/folders', folder);
  },

  devices: () => call<Device[]>('GET', '/rest/config/devices'),
  connections: () =>
    call<{ connections: Record<string, { connected: boolean; paused: boolean; address: string }> }>('GET', '/rest/system/connections'),
  async addDevice(deviceID: string, name: string) {
    const base = await call<Device>('GET', '/rest/config/defaults/device');
    return call('POST', '/rest/config/devices', { ...base, deviceID, name });
  },
  patchDevice: (id: string, p: Partial<Device>) => call('PATCH', `/rest/config/devices/${enc(id)}`, p),
  deleteDevice: (id: string) => call('DELETE', `/rest/config/devices/${enc(id)}`),

  pendingDevices: () => call<Record<string, { name: string; address: string; time: string }>>('GET', '/rest/cluster/pending/devices'),
  pendingFolders: () => call<Record<string, PendingFolder>>('GET', '/rest/cluster/pending/folders'),
  dismissDevice: (id: string) => call('DELETE', `/rest/cluster/pending/devices?device=${enc(id)}`),
  dismissFolder: (folder: string, device: string) =>
    call('DELETE', `/rest/cluster/pending/folders?folder=${enc(folder)}&device=${enc(device)}`),
};

export const typeLabel: Record<FolderType, string> = {
  sendreceive: 'Enviar e receber',
  sendonly: 'Só enviar',
  receiveonly: 'Só receber',
  receiveencrypted: 'Recebe criptografado',
};

export const versioningLabel: Record<string, string> = {
  '': 'Sem histórico',
  trashcan: 'Lixeira',
  simple: 'Simples',
  staggered: 'Escalonado',
  external: 'Externo',
};

export function stateLabel(s: FolderStatus | undefined, paused: boolean) {
  if (paused) return 'Pausada';
  if (!s) return '…';
  if (s.errors || s.pullErrors) return `${s.errors + s.pullErrors} erro(s)`;
  switch (s.state) {
    case 'idle':
      return s.needFiles ? `Faltam ${s.needFiles} arquivo(s)` : 'Em dia';
    case 'scanning':
      return 'Lendo a pasta';
    case 'syncing':
    case 'sync-preparing':
      return `Sincronizando ${pct(s)}%`;
    case 'scan-waiting':
    case 'sync-waiting':
      return 'Na fila';
    case 'error':
      return 'Erro';
    default:
      return s.state;
  }
}

export const pct = (s: FolderStatus) =>
  s.globalBytes ? Math.floor((100 * s.inSyncBytes) / s.globalBytes) : 100;

export function bytes(n: number) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i ? 1 : 0).replace('.', ',')} ${u[i]}`;
}

export const shortId = (id: string) => id.slice(0, 7);

/** Erro legível vindo do Rust ou do Syncthing. */
export const errText = (e: unknown) => (typeof e === 'string' ? e : e instanceof Error ? e.message : String(e));
