import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sync, type SyncInfo } from '../../native/sync';
import {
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
}

const empty: SyncState = {
  info: null, ready: false, myId: '', version: '', folders: [], devices: [], connections: {}, status: {},
  pendingDevices: [], pendingFolders: [],
};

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
        setS({ info, ready: true, myId, version, folders, devices, connections, status, pendingDevices, pendingFolders });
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
