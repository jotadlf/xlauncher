import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sync, type SyncInfo } from '../../native/sync';
import {
  ESPACO_ID,
  makeApi,
  type Connection,
  type DeviceCfg,
  type FolderCfg,
  type FolderStatus,
  type PendingDevice,
  type PendingFolder,
} from './api';

export const api = makeApi(async (method, path, body) =>
  Sync.api({ method, path, body: body === undefined ? undefined : JSON.stringify(body) }),
);

export interface SyncState {
  info: SyncInfo | null;
  ready: boolean; // API respondendo
  myId: string;
  version: string;
  folders: FolderCfg[];
  devices: DeviceCfg[];
  connections: Record<string, Connection>;
  status: Record<string, FolderStatus>;
  pendingDevices: PendingDevice[];
  pendingFolders: PendingFolder[];
  /** % livre por aparelho (só de quem tem Estoa novo) */
  space: Record<string, number>;
}

const empty: SyncState = {
  info: null, ready: false, myId: '', version: '', folders: [], devices: [], connections: {}, status: {},
  pendingDevices: [], pendingFolders: [], space: {},
};

/**
 * Espaço livre entre Estoas, sem serviço de fora: cada Estoa grava um arquivo vazio
 * "<ID>_<pct>.espaco" numa pasta escondida (estoa-espaco) que ele compartilha sozinho
 * com todos os aparelhos. Aparelho sem Estoa novo não manda: fica "sem dado".
 */
let lastEnsure = 0;
let lastWrite = 0;
let lastRead = 0;
let cachedSpace: Record<string, number> = {};
async function espaco(info: SyncInfo, myId: string, folders: FolderCfg[], devices: DeviceCfg[]) {
  if (!info.espacoDir || !myId || !Sync.space) return cachedSpace;
  const now = Date.now();
  const mine = folders.find((f) => f.id === ESPACO_ID);
  if (now - lastEnsure > 30_000) {
    lastEnsure = now;
    try {
      const all = devices.map((d) => d.deviceID);
      if (!mine) {
        await api.addFolder({ id: ESPACO_ID, label: 'Estoa (espaço livre)', path: info.espacoDir, type: 'sendreceive', devices: all.includes(myId) ? all : [myId, ...all] });
      } else {
        const missing = all.filter((d) => !mine.devices.some((x) => x.deviceID === d));
        if (missing.length)
          await api.saveFolder({ ...mine, devices: [...mine.devices, ...missing.map((deviceID) => ({ deviceID, introducedBy: '', encryptionPassword: '' }))] });
      }
    } catch {
      /* tenta de novo depois */
    }
  }
  if (now - lastWrite > 10 * 60_000) {
    lastWrite = now;
    try {
      const r = await Sync.space({ id: myId, paths: folders.filter((f) => f.id !== ESPACO_ID).map((f) => f.path) });
      cachedSpace = { ...cachedSpace, [myId]: r.pct };
      lastRead = 0;
    } catch {
      /* sem dado deste aparelho */
    }
  }
  if (mine && now - lastRead > 30_000) {
    lastRead = now;
    try {
      cachedSpace = { ...(await api.espaco()), ...(cachedSpace[myId] !== undefined ? { [myId]: cachedSpace[myId] } : {}) };
    } catch {
      /* pasta ainda carregando */
    }
  }
  return cachedSpace;
}

/** Lê o estado do motor a cada 3 s enquanto a tela está aberta. */
export function useSync() {
  const [s, setS] = useState<SyncState>(empty);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const info = await Sync.info();
      if (!info.running) {
        setS((p) => ({ ...p, info, ready: false }));
        return;
      }
      try {
        const [myId, folders, devices, connections, pendingDevices, pendingFolders] = await Promise.all([
          api.myId(), api.folders(), api.devices(), api.connections(), api.pendingDevices(), api.pendingFolders(),
        ]);
        const status: Record<string, FolderStatus> = {};
        await Promise.all(
          folders.map(async (f) => {
            try {
              status[f.id] = await api.folderStatus(f.id);
            } catch {
              /* pasta ainda carregando */
            }
          }),
        );
        let version = '';
        try {
          version = await api.version();
        } catch {
          /* ignora */
        }
        const space = await espaco(info, myId, folders, devices);
        setS({
          info, ready: true, myId, version, connections, status, devices, space,
          // A pasta escondida do espaço livre não aparece na lista nem como convite
          folders: folders.filter((f) => f.id !== ESPACO_ID),
          pendingFolders: pendingFolders.filter((p) => p.id !== ESPACO_ID),
          pendingDevices,
        });
      } catch {
        setS((p) => ({ ...p, info, ready: false }));
      }
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  const others = useMemo(() => s.devices.filter((d) => d.deviceID !== s.myId), [s.devices, s.myId]);
  const deviceName = useCallback(
    (id: string) => s.devices.find((d) => d.deviceID === id)?.name || id.slice(0, 7),
    [s.devices],
  );

  return { s, refresh, others, deviceName };
}
