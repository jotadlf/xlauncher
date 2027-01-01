import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { useGlass } from './modules/messages/wallpaper';
import { GridHome } from './home/GridHome';
import { FolderView } from './home/FolderUI';
import { dissolve, folderOf, inFolders, putInFolder, renameFolder, takeOut } from './home/folders';
import { Ajustes } from './components/Ajustes';
import { AppShell, isTabMod, type TabId } from './home/AppShell';
import { isDesktop } from './platform';
import './home/home.css';

type Overlay =
  | { kind: 'none' }
  | { kind: 'all' }
  | { kind: 'menu'; app: AppEntry }
  | { kind: 'settings' }
  | { kind: 'wall' }
  | { kind: 'folder'; fid: string }
  | { kind: 'putFolder'; id: string }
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
  // Não é a tela inicial padrão: grade simples, sem relógio nem barra (detecta sozinho)
  // (estoa.modo = "grade" ou "inicio" força um dos dois: usado no teste do emulador)
  const forced = typeof localStorage !== 'undefined' ? localStorage.getItem('estoa.modo') : null;
  const simple = forced ? forced === 'grade' : isHome === false && !isDesktop;
  const simpleRef = useRef(simple);
  simpleRef.current = simple;
  // Fora do modo launcher: menu de baixo, com o Chat Seguro primeiro (1/1)
  const [tab, setTab] = useState<TabId>('messages');
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const [tabKeys, setTabKeys] = useState<Partial<Record<TabId, number>>>({});
  /** Abre um módulo: com o menu de baixo, na aba dele (recarregada, para abrir na seção pedida); senão, por cima. */
  const openMod = (mod: EstoaModule, reload = false) => {
    if (simpleRef.current && isTabMod(mod.id)) {
      setOverlay({ kind: 'none' });
      if (reload) setTabKeys((k) => ({ ...k, [mod.id]: (k[mod.id as TabId] ?? 0) + 1 }));
      setTab(mod.id);
      return;
    }
    setOverlay({ kind: 'module', mod });
  };
  const openModRef = useRef(openMod);
  openModRef.current = openMod;
  const glass = useGlass();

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
        // Grade simples (não é a tela inicial): Voltar sem nada aberto sai do Estoa, como um app
        setOverlay((o) => {
          if (o.kind === 'none' && simpleRef.current) {
            // Numa aba que não é o Chat Seguro, Voltar vai para o Chat; no Chat, sai do Estoa
            if (tabRef.current !== 'messages') setTab('messages');
            else CapApp.minimizeApp().catch(() => {});
          }
          return { kind: 'none' };
        });
      }),
    ];
    const onHome = () => setOverlay({ kind: 'none' });
    window.addEventListener('estoahome', onHome);
    // Um módulo pede para abrir outro (ex.: Mensagens → Mapas, "Ver no mapa")
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent<{ module: string }>).detail?.module;
      const mod = modules.find((m) => m.id === id);
      if (!mod) return;
      // Com o menu de baixo, o módulo que tem aba abre na aba (recarregada para ler o pedido)
      openModRef.current(mod, true);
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

  // Grade simples (sem ser a tela inicial padrão): só o que é do Estoa (módulos, Ajustes,
  // Pânico e pastas). Os apps do celular só aparecem quando ele é a tela inicial (pedido dele em 31/12).
  const simpleFolders = useMemo(() => {
    const out: Record<string, { name: string; items: string[] }> = {};
    for (const [fid, f] of Object.entries(prefs.folders ?? {})) {
      // Sem apps do celular e sem o que já está no menu de baixo (Chat, Arquivos, Mapas, Biblioteca)
      const items = f.items.filter((x) => !x.startsWith('a:') && !(x.startsWith('m:') && isTabMod(x.slice(2))));
      if (items.length) out[fid] = { ...f, items };
    }
    return out;
  }, [prefs.folders]);
  const gridOrder = useMemo(() => {
    const inF = inFolders(prefs);
    const fids = Object.keys(simpleFolders);
    // Os módulos do menu de baixo não se repetem na aba Mais (pedido dele em 1/1)
    const universe = new Set<string>([...moduleIds.filter((m) => !isTabMod(m)).map((m) => 'm:' + m), 's:settings', 's:panic', ...fids]);
    const seed = [...layout.top, ...layout.dock, ...layout.off, ...fids];
    const out: string[] = [];
    for (const id of [...(prefs.grid ?? []), ...seed]) if (universe.has(id) && !inF.has(id) && !out.includes(id)) out.push(id);
    return out;
  }, [prefs, moduleIds, layout, simpleFolders]);
  // Guarda a ordem da grade simples sem perder a posição de apps que estavam nela antes da 0.2.2.
  const keepGrid = (p: Prefs) => p.grid ?? gridOrder;

  const runItem = (id: string) => {
    if (id.startsWith('a:')) {
      const a = byPkg.get(id.slice(2));
      if (a) open(a);
      return;
    }
    const it = estoaItem(id);
    if (it?.mod) return openMod(it.mod);
    if (id === 's:settings') return setOverlay({ kind: 'settings' });
    if (id === 's:panic') return setOverlay({ kind: 'panic' });
    if (id === 's:apps') return setOverlay({ kind: 'all' });
  };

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
      {simple ? (
        <AppShell
          tab={tab}
          onTab={setTab}
          keys={tabKeys}
          more={
            <GridHome
              order={gridOrder}
              apps={byPkg}
              folders={simpleFolders}
              glass={glass}
              onOrder={(ids) => update((p) => ({ ...p, grid: ids }))}
              onOpenApp={open}
              onAppMenu={menu}
              onOpenModule={(mod) => openMod(mod)}
              onOpenFolder={(fid) => setOverlay({ kind: 'folder', fid })}
              onItemMenu={(id) => setOverlay({ kind: 'putFolder', id })}
              onSettings={() => setOverlay({ kind: 'settings' })}
            />
          }
        />
      ) : (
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
          folders={prefs.folders}
          onOpenFolder={(fid) => setOverlay({ kind: 'folder', fid })}
          glass={glass}
        />
      )}

      {overlay.kind === 'folder' && prefs.folders?.[overlay.fid] && (
        <FolderView
          folder={simple ? { ...prefs.folders[overlay.fid], items: prefs.folders[overlay.fid].items.filter((x) => !x.startsWith('a:') && !(x.startsWith('m:') && isTabMod(x.slice(2)))) } : prefs.folders[overlay.fid]}
          apps={byPkg}
          candidates={[...moduleIds.filter((m) => !simple || !isTabMod(m)).map((m) => 'm:' + m), 's:settings', 's:panic', ...(simple ? [] : drawerApps.map((a) => 'a:' + a.packageName))]}
          onOpenItem={runItem}
          onAppMenu={menu}
          onRename={(name) => update((p) => renameFolder(p, overlay.fid, name))}
          onRemove={(id) => update((p) => takeOut({ ...withLayout(p, layout), grid: keepGrid(p) }, overlay.fid, id))}
          onAdd={(ids) => update((p) => ids.reduce<Prefs>((acc, id) => putInFolder(acc, id, { fid: overlay.fid }), { ...withLayout(p, layout), grid: keepGrid(p) }))}
          onDissolve={() => { update((p) => dissolve({ ...withLayout(p, layout), grid: keepGrid(p) }, overlay.fid)); close(); }}
          onClose={close}
        />
      )}

      {overlay.kind === 'putFolder' && (
        <PutInFolder
          name={estoaItem(overlay.id)?.label ?? byPkg.get(overlay.id.slice(2))?.label ?? ''}
          folders={prefs.folders ?? {}}
          onPick={(target) => {
            // Guarda a grade e a tela inicial como estão antes de mexer, para a pasta entrar no lugar certo
            update((p) => putInFolder({ ...withLayout(p, layout), grid: keepGrid(p) }, overlay.id, target));
            close();
          }}
          onClose={close}
        />
      )}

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
                <SheetItem onClick={() => setOverlay({ kind: 'putFolder', id: 'a:' + pkg })}>
                  {folderOf(prefs, 'a:' + pkg) ? 'Mudar de pasta' : 'Pôr numa pasta'}
                </SheetItem>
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
        <Ajustes
          isHome={isHome}
          apps={apps.length}
          customDrawer={!!prefs.drawerOrder?.length}
          onClose={close}
          onWall={() => setOverlay({ kind: 'wall' })}
          onEnergy={() => setOverlay({ kind: 'energy' })}
          onPanic={() => setOverlay({ kind: 'panic' })}
          onReload={() => { refresh(); close(); }}
          onDrawerAlpha={() => { update((p) => ({ ...p, drawerOrder: [] })); close(); }}
          onOpenModule={(mod) => openMod(mod, true)}
        />
      )}
    </div>
  );
}

/** Escolher a pasta de um item: uma existente ou uma nova, com nome. */
function PutInFolder({ name, folders, onPick, onClose }: { name: string; folders: Record<string, { name: string; items: string[] }>; onPick: (t: { fid: string } | { name: string }) => void; onClose: () => void }) {
  const [novo, setNovo] = useState('');
  return (
    <Sheet title={`Pôr ${name} numa pasta`} onClose={onClose}>
      {Object.entries(folders).map(([fid, f]) => (
        <SheetItem key={fid} onClick={() => onPick({ fid })}>{f.name}<span className="sheet-sub">{f.items.length} itens</span></SheetItem>
      ))}
      <div className="sheet-pad put-new">
        <input className="search" data-nav placeholder="Nova pasta: nome" value={novo} maxLength={30} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && novo.trim() && onPick({ name: novo.trim() })} />
        <button className="msg-btn" data-nav disabled={!novo.trim()} onClick={() => onPick({ name: novo.trim() })}>Criar</button>
      </div>
    </Sheet>
  );
}
