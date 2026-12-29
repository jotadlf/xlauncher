import { useCallback, useEffect, useMemo, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Launcher, type AppEntry } from './native/launcher';
import { loadPrefs, pushRecent, savePrefs, toggleIn, type Prefs } from './store';
import { modules } from './modules/registry';
import type { EstoaModule } from './modules/types';
import { moveFocus } from './nav';
import { Clock } from './components/Clock';
import { AppTile } from './components/AppTile';
import { AllApps } from './components/AllApps';
import { Sheet, SheetItem } from './components/Sheet';
import { ModuleScreen } from './components/ModuleScreen';
import { GearIcon, SearchIcon } from './modules/icons';

const TABS = ['FAVORITOS', 'JOGOS', 'APPS', 'OFFLINE'] as const;
type Tab = (typeof TABS)[number];

type Overlay =
  | { kind: 'none' }
  | { kind: 'all' }
  | { kind: 'menu'; app: AppEntry }
  | { kind: 'settings' }
  | { kind: 'module'; mod: EstoaModule };

export default function App() {
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [tab, setTab] = useState<Tab>(() => (TABS.includes(prefs.lastTab as Tab) ? (prefs.lastTab as Tab) : 'APPS'));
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
    return () => {
      subs.forEach((s) => s.then((h) => h.remove()));
      window.removeEventListener('estoahome', onHome);
    };
  }, [refresh]);

  useEffect(() => update((p) => ({ ...p, lastTab: tab })), [tab, update]);

  const favorites = useMemo(() => new Set(prefs.favorites), [prefs.favorites]);
  const byPkg = useMemo(() => new Map(apps.map((a) => [a.packageName, a])), [apps]);
  const isGame = useCallback(
    (a: AppEntry) => (prefs.forceGame.includes(a.packageName) ? true : prefs.forceApp.includes(a.packageName) ? false : a.isGame),
    [prefs.forceGame, prefs.forceApp],
  );

  const pick = (ids: string[]) => ids.map((id) => byPkg.get(id)).filter((a): a is AppEntry => !!a);
  const list: AppEntry[] =
    tab === 'FAVORITOS' ? pick(prefs.favorites) : tab === 'JOGOS' ? apps.filter(isGame) : tab === 'APPS' ? pick(prefs.pinned) : [];

  const open = (a: AppEntry) => {
    update((p) => ({ ...p, recent: pushRecent(p.recent, a.packageName) }));
    setOverlay({ kind: 'none' });
    Launcher.launch({ packageName: a.packageName, activity: a.activity }).catch(() => {});
  };
  const menu = (a: AppEntry) => setOverlay({ kind: 'menu', app: a });

  // Teclado / controle: setas movem o foco; [ ] ou L1/R1 trocam de aba.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow')) {
        const t = e.target as HTMLElement;
        if (t.tagName === 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
        e.preventDefault();
        const root = document.querySelector('.scrim, .panel') ?? document;
        moveFocus(e.key as 'ArrowUp', root);
        return;
      }
      if (overlay.kind !== 'none') return;
      const i = TABS.indexOf(tab);
      if (e.key === '[' || e.key === 'PageUp' || e.key === 'GamepadLeftShoulder') setTab(TABS[(i + TABS.length - 1) % TABS.length]);
      if (e.key === ']' || e.key === 'PageDown' || e.key === 'GamepadRightShoulder') setTab(TABS[(i + 1) % TABS.length]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, overlay.kind]);

  const empty: Record<Tab, string> = {
    FAVORITOS: 'Nenhum favorito. Segure um app e toque em Favoritar.',
    JOGOS: 'Nenhum jogo encontrado. Segure um app e marque como jogo.',
    APPS: 'Nenhum app fixado. Abra Todos os apps, segure um app e fixe aqui.',
    OFFLINE: '',
  };

  return (
    <div className="shell">
      <header className="top">
        <Clock />
        <div className="top-actions">
          <button className="icon-btn" data-nav aria-label="Todos os apps" onClick={() => setOverlay({ kind: 'all' })}>
            <SearchIcon />
          </button>
          <button className="icon-btn" data-nav aria-label="Opções" onClick={() => setOverlay({ kind: 'settings' })}>
            <GearIcon />
          </button>
        </div>
      </header>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t} data-nav className={'tab' + (t === tab ? ' active' : '')} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>

      <main className="content">
        {tab === 'OFFLINE' ? (
          <div className="modules">
            {modules.map((m) => {
              const Icon = m.icon;
              return (
                <button key={m.id} className="module" data-nav onClick={() => setOverlay({ kind: 'module', mod: m })}>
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
        ) : loading ? (
          <div className="empty">Carregando apps…</div>
        ) : list.length ? (
          <div className="grid">
            {list.map((a) => (
              <AppTile key={a.packageName + a.activity} app={a} favorite={favorites.has(a.packageName)} onOpen={open} onMenu={menu} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <p>{empty[tab]}</p>
            {tab !== 'JOGOS' && (
              <button className="text-btn" data-nav onClick={() => setOverlay({ kind: 'all' })}>
                Todos os apps
              </button>
            )}
          </div>
        )}
      </main>

      {overlay.kind === 'all' && (
        <AllApps apps={apps} favorites={favorites} onOpen={open} onMenu={menu} onClose={() => setOverlay({ kind: 'none' })} />
      )}

      {overlay.kind === 'module' && <ModuleScreen mod={overlay.mod} onClose={() => setOverlay({ kind: 'none' })} />}

      {overlay.kind === 'menu' && (
        <Sheet title={overlay.app.label} onClose={() => setOverlay({ kind: 'none' })}>
          {(() => {
            const a = overlay.app;
            const pkg = a.packageName;
            const close = () => setOverlay({ kind: 'none' });
            return (
              <>
                <SheetItem onClick={() => open(a)}>Abrir</SheetItem>
                <SheetItem onClick={() => { update((p) => ({ ...p, favorites: toggleIn(p.favorites, pkg) })); close(); }}>
                  {favorites.has(pkg) ? 'Tirar dos favoritos' : 'Favoritar'}
                </SheetItem>
                <SheetItem onClick={() => { update((p) => ({ ...p, pinned: toggleIn(p.pinned, pkg) })); close(); }}>
                  {prefs.pinned.includes(pkg) ? 'Tirar da aba APPS' : 'Fixar na aba APPS'}
                </SheetItem>
                <SheetItem
                  onClick={() => {
                    const game = !isGame(a);
                    update((p) => ({
                      ...p,
                      forceGame: game ? [...p.forceGame.filter((x) => x !== pkg), pkg] : p.forceGame.filter((x) => x !== pkg),
                      forceApp: game ? p.forceApp.filter((x) => x !== pkg) : [...p.forceApp.filter((x) => x !== pkg), pkg],
                    }));
                    close();
                  }}
                >
                  {isGame(a) ? 'Não é jogo' : 'Marcar como jogo'}
                </SheetItem>
                <SheetItem muted onClick={() => { Launcher.appDetails({ packageName: pkg }); close(); }}>
                  Informações do app
                </SheetItem>
              </>
            );
          })()}
        </Sheet>
      )}

      {overlay.kind === 'settings' && (
        <Sheet title="Opções" onClose={() => setOverlay({ kind: 'none' })}>
          <SheetItem onClick={() => Launcher.openHomeSettings()}>
            {isHome ? 'Estoa já é a tela inicial' : 'Usar o Estoa como tela inicial'}
          </SheetItem>
          <SheetItem onClick={() => { refresh(); setOverlay({ kind: 'none' }); }}>Reler apps</SheetItem>
          <div className="sheet-foot">Estoa 0.1 · GPLv3 · {apps.length} apps</div>
        </Sheet>
      )}
    </div>
  );
}
