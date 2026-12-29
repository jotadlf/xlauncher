import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock } from '../components/Clock';
import { ModuleScreen } from '../components/ModuleScreen';
import { Sheet, SheetItem } from '../components/Sheet';
import { modules } from '../modules/registry';
import type { EstoaModule } from '../modules/types';
import { GearIcon } from '../modules/icons';
import { st, errText, type Device, type Folder, type FolderStatus, type PendingFolder } from './syncthing';
import { FoldersTab } from './FoldersTab';
import { DevicesTab } from './DevicesTab';
import './desktop.css';

const TABS = ['PASTAS', 'APARELHOS', 'OFFLINE'] as const;
type Tab = (typeof TABS)[number];
const TAB_KEY = 'estoa.desktop.tab';

export interface StData {
  myID: string;
  version: string;
  address: string;
  folders: Folder[];
  status: Record<string, FolderStatus>;
  devices: Device[];
  connected: Record<string, { connected: boolean; address: string }>;
  pendingDevices: Record<string, { name: string; address: string; time: string }>;
  pendingFolders: Record<string, PendingFolder>;
}

const emptyData: StData = {
  myID: '',
  version: '',
  address: '',
  folders: [],
  status: {},
  devices: [],
  connected: {},
  pendingDevices: {},
  pendingFolders: {},
};

/** Estoa no PC: as pastas e aparelhos do Syncthing deste computador e os módulos offline. */
export default function DesktopApp() {
  const [tab, setTab] = useState<Tab>(() => {
    const t = localStorage.getItem(TAB_KEY) as Tab | null;
    return t && TABS.includes(t) ? t : 'PASTAS';
  });
  const [data, setData] = useState<StData>(emptyData);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [settings, setSettings] = useState(false);
  const [mod, setMod] = useState<EstoaModule | null>(null);
  const busy = useRef(false);

  useEffect(() => localStorage.setItem(TAB_KEY, tab), [tab]);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const [info, sys, ver, folders, devices, conns, pd, pf] = await Promise.all([
        st.info(),
        st.status(),
        st.version(),
        st.folders(),
        st.devices(),
        st.connections(),
        st.pendingDevices().catch(() => ({})),
        st.pendingFolders().catch(() => ({})),
      ]);
      const status: Record<string, FolderStatus> = {};
      await Promise.all(
        folders.map(async (f) => {
          try {
            status[f.id] = await st.folderStatus(f.id);
          } catch {
            /* pasta pausada ou recém-criada */
          }
        }),
      );
      setData({
        myID: sys.myID,
        version: ver.version,
        address: info.address,
        folders: folders.sort((a, b) => (a.label || a.id).localeCompare(b.label || b.id, 'pt-BR')),
        status,
        devices: devices.sort((a, b) => (a.name || a.deviceID).localeCompare(b.name || b.deviceID, 'pt-BR')),
        connected: conns.connections ?? {},
        pendingDevices: pd ?? {},
        pendingFolders: pf ?? {},
      });
      setError(null);
    } catch (e) {
      setError(errText(e));
    } finally {
      busy.current = false;
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  const offline = modules.filter((m) => m.id !== 'sync');
  const pendingCount = Object.keys(data.pendingDevices).length;
  const offerCount = Object.keys(data.pendingFolders).length;

  return (
    <div className="shell desk">
      <header className="top">
        <Clock />
        <div className="top-actions">
          <button className="icon-btn" aria-label="Opções" onClick={() => setSettings(true)}>
            <GearIcon />
          </button>
        </div>
      </header>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t} className={'tab' + (t === tab ? ' active' : '')} onClick={() => setTab(t)}>
            {t}
            {t === 'PASTAS' && offerCount > 0 && <span className="dot" />}
            {t === 'APARELHOS' && pendingCount > 0 && <span className="dot" />}
          </button>
        ))}
      </nav>

      <main className="content">
        {error && tab !== 'OFFLINE' ? (
          <div className="notice">
            <p className="notice-title">Sem conexão com o Syncthing</p>
            <p>{error}</p>
            <p className="dim">O Estoa usa o Syncthing deste PC. Para ligar:</p>
            <pre>systemctl --user enable --now syncthing</pre>
            <button className="text-btn" onClick={refresh}>
              Tentar de novo
            </button>
          </div>
        ) : !loaded && tab !== 'OFFLINE' ? (
          <div className="empty">Lendo o Syncthing…</div>
        ) : tab === 'PASTAS' ? (
          <FoldersTab data={data} refresh={refresh} />
        ) : tab === 'APARELHOS' ? (
          <DevicesTab data={data} refresh={refresh} />
        ) : (
          <div className="modules">
            {offline.map((m) => {
              const Icon = m.icon;
              return (
                <button key={m.id} className="module" onClick={() => setMod(m)}>
                  <span className="module-icon">
                    <Icon />
                  </span>
                  <span className="module-text">
                    <span className="module-title">{m.title}</span>
                    <span className="module-sub">{m.Screen ? m.subtitle : `${m.subtitle} · etapa ${m.stage}`}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {mod && <ModuleScreen mod={mod} onClose={() => setMod(null)} />}

      {settings && (
        <Sheet title="Opções" onClose={() => setSettings(false)}>
          <SheetItem
            onClick={async () => {
              const { openUrl } = await import('@tauri-apps/plugin-opener');
              if (data.address) openUrl(data.address);
              setSettings(false);
            }}
          >
            Abrir o Syncthing completo
          </SheetItem>
          <SheetItem onClick={() => { refresh(); setSettings(false); }}>Reler agora</SheetItem>
          <div className="sheet-foot">
            Estoa 0.1 para PC · GPLv3
            {data.version && ` · Syncthing ${data.version}`}
            {data.address && ` · ${data.address}`}
          </div>
        </Sheet>
      )}
    </div>
  );
}
