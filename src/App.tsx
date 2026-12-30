import { useCallback, useEffect, useMemo, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Launcher, type AppEntry } from './native/launcher';
import { loadPrefs, pushRecent, savePrefs, type Prefs } from './store';
import { modules } from './modules/registry';
import type { EstoaModule } from './modules/types';
import { moveFocus } from './nav';
import { AllApps, drawerKey } from './components/AllApps';
import { applyOrder } from './components/sortable';
import { Sheet, SheetItem } from './components/Sheet';
import { ModuleScreen } from './components/ModuleScreen';
import { HomeScreen, estoaItem } from './home/HomeScreen';
import { addToHome, getLayout, sendToDrawer, withLayout, type HomeLayout } from './home/layout';
import { PanicSheet } from './components/PanicSheet';
import { EnergySheet } from './components/EnergySheet';
import { WallPicker } from './modules/messages/MessagesScreen';
import { Messages } from './native/messages';
import './home/home.css';

type Overlay =
  | { kind: 'none' }
  | { kind: 'all' }
  | { kind: 'menu'; app: AppEntry }
  | { kind: 'settings' }
  | { kind: 'wall' }
  | { kind: 'panic' }
  | { kind: 'energy' }
  | { kind: 'module'; mod: EstoaModule };

export default function App() {
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [loading, setLoading] = useState(true);
  // A antiga aba APPS (apps fixados) vira favoritos da tela inicial.
  const [prefs, setPrefs] = useState<Prefs>(() => {
    const p = loadPrefs();
    return { ...p, favorites: [...p.favorites, ...p.pinned.filter((x) => !p.favorites.includes(x))], pinned: [] };
  });
  const [overlay, setOverlay] = useState<Overlay>({ kind: 'none' });
  const [isHome, setIsHome] = useState<boolean | null>(null);

  const update = useCallback((fn: (p: Prefs) => Prefs) => {
    setPrefs((p) => {
      const n = fn(p);
      savePrefs(n);
      return n;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const { apps } = await Launcher.listApps({ icons: true });
      apps.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
      setApps(apps);
    } finally {
      setLoading(false);
    }
    Launcher.isDefaultHome().then((r) => setIsHome(r.value)).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const subs = [
      Launcher.addListener('appsChanged', () => refresh()),
      CapApp.addListener('resume', () => refresh()),
      // Com este listener o botão Voltar não fecha a tela inicial.
      CapApp.addListener('backButton', () => {
        // Um módulo pode segurar o Voltar para sair de uma subtela (preventDefault).
        if (!window.dispatchEvent(new Event('estoaback', { cancelable: true }))) return;
        setOverlay({ kind: 'none' });
      }),
    ];
    const onHome = () => setOverlay({ kind: 'none' });
    window.addEventListener('estoahome', onHome);
    // Um módulo pede para abrir outro (ex.: Mensagens → Mapas, "Ver no mapa")
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent<{ module: string }>).detail?.module;
      const mod = modules.find((m) => m.id === id);
      if (mod) setOverlay({ kind: 'module', mod });
    };
    window.addEventListener('estoaopen', onOpen);
    return () => {
      subs.forEach((s) => s.then((h) => h.remove()));
      window.removeEventListener('estoahome', onHome);
      window.removeEventListener('estoaopen', onOpen);
    };
  }, [refresh]);

  const favorites = useMemo(() => new Set(prefs.favorites), [prefs.favorites]);
  const byPkg = useMemo(() => new Map(apps.map((a) => [a.packageName, a])), [apps]);

  // Gaveta: ordem que ele arrumou; apps novos entram no fim, em ordem alfabética.
  const drawerApps = useMemo(() => applyOrder(apps, drawerKey, prefs.drawerOrder), [apps, prefs.drawerOrder]);

  // Tela inicial: todo ícone (Bunker, Apps, Opções, Pânico, apps) num layout só.
  const moduleIds = useMemo(() => modules.map((m) => m.id), []);
  const layout = useMemo(() => getLayout(prefs, moduleIds), [prefs, moduleIds]);
  const setLayout = useCallback((l: HomeLayout) => update((p) => withLayout(p, l)), [update]);

  const open = (a: AppEntry) => {
    update((p) => ({ ...p, recent: pushRecent(p.recent, a.packageName) }));
    setOverlay({ kind: 'none' });
    Launcher.launch({ packageName: a.packageName, activity: a.activity }).catch(() => {});
  };
  const menu = (a: AppEntry) => setOverlay({ kind: 'menu', app: a });
  const close = () => setOverlay({ kind: 'none' });

  // Teclado / controle: setas movem o foco entre os ícones.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.key.startsWith('Arrow')) return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
      e.preventDefault();
      const root = document.querySelector('.scrim, .panel') ?? document;
      moveFocus(e.key as 'ArrowUp', root);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="shell-home">
      <HomeScreen
        apps={byPkg}
        loading={loading}
        onOpenApp={open}
        onAppMenu={menu}
        onOpenModule={(mod) => setOverlay({ kind: 'module', mod })}
        onAllApps={() => setOverlay({ kind: 'all' })}
        onSettings={() => setOverlay({ kind: 'settings' })}
        layout={layout}
        onLayout={setLayout}
      />

      {overlay.kind === 'all' && (
        <AllApps
          apps={drawerApps}
          favorites={favorites}
          onOpen={open}
          onMenu={menu}
          onClose={close}
          onOrder={(keys) => update((p) => ({ ...p, drawerOrder: keys }))}
          onToHome={(id) => setLayout(addToHome(layout, id))}
          extras={layout.off.map((id) => {
            const it = estoaItem(id)!;
            const run: Record<string, () => void> = {
              's:apps': close,
              's:settings': () => setOverlay({ kind: 'settings' }),
              's:panic': () => setOverlay({ kind: 'panic' }),
            };
            return {
              id,
              label: it?.label ?? id,
              icon: it?.icon,
              onOpen: it?.mod ? () => setOverlay({ kind: 'module', mod: it.mod! }) : run[id] ?? close,
            };
          }).filter((x) => x.icon)}
        />
      )}


      {overlay.kind === 'module' && <ModuleScreen mod={overlay.mod} onClose={close} />}

      {overlay.kind === 'menu' && (
        <Sheet title={overlay.app.label} onClose={close}>
          {(() => {
            const a = overlay.app;
            const pkg = a.packageName;
            return (
              <>
                <SheetItem onClick={() => open(a)}>Abrir</SheetItem>
                <SheetItem
                  onClick={() => {
                    setLayout(favorites.has(pkg) ? sendToDrawer(layout, 'a:' + pkg) : addToHome(layout, 'a:' + pkg));
                    close();
                  }}
                >
                  {favorites.has(pkg) ? 'Tirar da tela inicial' : 'Favoritar (tela inicial)'}
                </SheetItem>
                <SheetItem muted onClick={() => { Launcher.appDetails({ packageName: pkg }); close(); }}>
                  Informações do app
                </SheetItem>
              </>
            );
          })()}
        </Sheet>
      )}

      {overlay.kind === 'panic' && <PanicSheet onClose={close} />}
      {overlay.kind === 'energy' && <EnergySheet onClose={close} />}
      {overlay.kind === 'wall' && (
        <Sheet title="Papel de parede" onClose={close}>
          <div className="msg-form sheet-pad">
            <WallPicker target="home" title="Tela inicial" />
            <WallPicker target="chat" title="Chat Seguro" />
          </div>
        </Sheet>
      )}

      {overlay.kind === 'settings' && (
        <Sheet title="Opções" onClose={close}>
          <SheetItem onClick={() => Launcher.openHomeSettings()}>
            {isHome ? 'Estoa já é a tela inicial' : 'Usar o Estoa como tela inicial'}
          </SheetItem>
          <SheetItem onClick={() => { refresh(); close(); }}>Reler apps</SheetItem>
          <SheetItem onClick={() => setOverlay({ kind: 'wall' })}>Papel de parede</SheetItem>
          <SheetItem onClick={() => setOverlay({ kind: 'energy' })}>Bateria e calor</SheetItem>
          <SecurityItems />
          {!!prefs.drawerOrder?.length && (
            <SheetItem muted onClick={() => { update((p) => ({ ...p, drawerOrder: [] })); close(); }}>
              Gaveta em ordem alfabética
            </SheetItem>
          )}
          <div className="sheet-foot">Estoa 0.2 · GPLv3 · {apps.length} apps</div>
        </Sheet>
      )}
    </div>
  );
}

/** Opções de segurança do Estoa (celular): print e senha ao voltar. */
function SecurityItems() {
  const [print, setPrint] = useState<boolean | null>(null);
  const [relock, setRelock] = useState<boolean | null>(null);
  useEffect(() => {
    Launcher.printOptions?.().then((r) => setPrint(r.block)).catch(() => {});
    Messages.lockOptions?.().then((r) => setRelock(r.relockOnLeave)).catch(() => {});
  }, []);
  return (
    <>
      {print !== null && (
        <SheetItem onClick={() => Launcher.printOptions!({ block: !print }).then((r) => setPrint(r.block)).catch(() => {})}>
          Bloquear print no Estoa: {print ? 'ligado' : 'desligado'}
          <span className="sheet-sub">O Chat Seguro bloqueia sempre.</span>
        </SheetItem>
      )}
      {relock !== null && (
        <SheetItem onClick={() => Messages.lockOptions!({ relockOnLeave: !relock }).then((r) => setRelock(r.relockOnLeave)).catch(() => {})}>
          Pedir a senha ao voltar ao Estoa: {relock ? 'ligado' : 'desligado'}
          <span className="sheet-sub">Depois de 1 minuto fora, os módulos do Bunker pedem a senha. O Chat Seguro continua recebendo.</span>
        </SheetItem>
      )}
    </>
  );
}
