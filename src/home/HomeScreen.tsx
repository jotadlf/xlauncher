import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FolderTile, type Folder } from './FolderUI';
import { useWall, wallProps } from '../modules/messages/wallpaper';
import { PanicSheet } from '../components/PanicSheet';
import type { AppEntry } from '../native/launcher';
import type { EstoaModule } from '../modules/types';
import { modules } from '../modules/registry';
import { AppTile } from '../components/AppTile';
import { Clock } from '../components/Clock';
import { AppIcon, bunkerIcons, systemIcons } from './appIcons';
import { sortBusy, useSortable, type SortBind } from '../components/sortable';
import { isDesktop } from '../platform';
import { SYS, moveOver, moveToList, sendToDrawer, type HomeLayout, type ListName } from './layout';

interface Props {
  /** Apps do Android instalados, por pacote (para os itens "a:" da tela inicial). */
  apps: Map<string, AppEntry>;
  loading: boolean;
  onOpenApp: (a: AppEntry) => void;
  onAppMenu: (a: AppEntry) => void;
  onOpenModule: (m: EstoaModule) => void;
  onAllApps: () => void;
  onSettings: () => void;
  /** PC: sem apps do Android. */
  desktop?: boolean;
  /** Arrumação salva. Sem onLayout, a tela é fixa. */
  layout?: HomeLayout;
  onLayout?: (l: HomeLayout) => void;
  /** Pastas (0.2.1). */
  folders?: Record<string, Folder>;
  onOpenFolder?: (fid: string) => void;
  /** Efeito vidro (barra translúcida sem desfoque ao vivo). */
  glass?: boolean;
}

const sysLabel: Record<string, string> = { apps: 'Apps', settings: 'Ajustes', panic: 'Pânico' };

/** Botão de ícone com nome embaixo, como na tela de um celular. */
export function IconButton({ icon, label, onClick, dim, sort }: { icon: ReactNode; label: string; onClick: () => void; dim?: boolean; sort?: SortBind }) {
  return (
    <button
      className={'home-app' + (dim ? ' soon' : '')}
      data-nav
      {...sort}
      onClick={onClick}
      onContextMenu={sort ? (e) => e.preventDefault() : undefined}
    >
      {icon}
      <span className="home-app-label">{label}</span>
    </button>
  );
}

/** Ícone e nome de um módulo ou botão do Estoa (também usados na gaveta). */
export function estoaItem(id: string): { label: string; icon: ReactNode; mod?: EstoaModule } | null {
  if (id.startsWith('s:')) {
    const k = id.slice(2) as keyof typeof systemIcons;
    // No PC não tem apps do Android: o botão Apps abre a gaveta só com os itens do Estoa
    const label = isDesktop && k === 'apps' ? 'Gaveta' : sysLabel[k];
    return systemIcons[k] ? { label, icon: <AppIcon spec={systemIcons[k]} /> } : null;
  }
  if (id.startsWith('m:')) {
    const m = modules.find((x) => x.id === id.slice(2));
    if (!m) return null;
    const spec = bunkerIcons[m.id];
    const Fallback = m.icon;
    const icon = spec ? (
      <AppIcon spec={spec} />
    ) : (
      <span className="app-icon app-icon-plain">
        <Fallback />
      </span>
    );
    return { label: m.title, icon, mod: m };
  }
  return null;
}

/**
 * Tela inicial estilo smartphone: relógio, grade de ícones e barra de baixo.
 * Todo ícone (módulos do Bunker, Apps, Opções, Pânico e apps) é igual:
 * segurar e arrastar muda o lugar, passa entre a grade e a barra, e a área
 * no topo manda para a gaveta. Deslizar para cima abre a gaveta.
 */
export function HomeScreen(p: Props) {
  const touch = useRef<{ y: number; t: number } | null>(null);
  const [panic, setPanic] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);

  // Voltar fecha a folha do Pânico.
  useEffect(() => {
    if (!panic) return;
    const onBack = (e: Event) => {
      e.preventDefault();
      setPanic(false);
    };
    window.addEventListener('estoaback', onBack);
    return () => window.removeEventListener('estoaback', onBack);
  }, [panic]);

  const hidden = (id: string) =>
    !!p.desktop &&
    (id.startsWith('a:') || (id.startsWith('m:') && !!modules.find((m) => m.id === id.slice(2))?.androidOnly));
  const layout: HomeLayout = p.layout ?? {
    top: modules.map((m) => 'm:' + m.id),
    dock: SYS.map((s) => 's:' + s),
    off: [],
  };
  const homeWall = useWall('home');
  const canDrag = !!p.onLayout;
  const set = (n: HomeLayout) => n !== layout && p.onLayout?.(n);

  const sort = useSortable(
    'home',
    {
      onMove: (id, over) => set(moveOver(layout, id, over)),
      onEnterList: (id, list) => set(moveToList(layout, id, list as ListName)),
      onDrop: (id, zone) => zone === 'drawer' && set(sendToDrawer(layout, id)),
      onLongPress: (id) => {
        const a = id.startsWith('a:') ? p.apps.get(id.slice(2)) : undefined;
        if (a) p.onAppMenu(a);
      },
      onDragChange: setDragging,
    },
    canDrag,
  );

  const sysClick: Record<string, () => void> = {
    apps: p.onAllApps,
    settings: p.onSettings,
    panic: () => setPanic(true),
  };

  const render = (id: string) => {
    if (hidden(id)) return null;
    const bind = canDrag ? sort(id) : undefined;
    if (id.startsWith('f:')) {
      const f = p.folders?.[id];
      if (!f) return null;
      return <FolderTile key={id} folder={f} apps={p.apps} onOpen={() => p.onOpenFolder?.(id)} sort={bind} />;
    }
    if (id.startsWith('a:')) {
      const a = p.apps.get(id.slice(2));
      if (!a) return null; // desinstalado (ou ainda carregando)
      return <AppTile key={id} app={a} favorite={false} onOpen={p.onOpenApp} onMenu={p.onAppMenu} sort={bind} />;
    }
    const it = estoaItem(id);
    if (!it) return null;
    const onClick = it.mod ? () => p.onOpenModule(it.mod!) : sysClick[id.slice(2)];
    return <IconButton key={id} icon={it.icon} label={it.label} dim={!!it.mod && !it.mod.Screen} sort={bind} onClick={onClick} />;
  };

  const wall = wallProps(homeWall);
  const top = layout.top.map(render).filter(Boolean);
  const dock = layout.dock.map(render).filter(Boolean);
  const dragLabel = dragging ? estoaItem(dragging)?.label ?? p.apps.get(dragging.slice(2))?.label : '';

  return (
    <div
      className={'home ' + wall.className + (p.glass ? ' glass' : '') + (dragging ? ' home-dragging' : '')}
      style={wall.style}
      onTouchStart={(e) => (touch.current = { y: e.touches[0].clientY, t: Date.now() })}
      onTouchEnd={(e) => {
        const s = touch.current;
        touch.current = null;
        if (!s || sortBusy()) return;
        const dy = s.y - e.changedTouches[0].clientY;
        if (dy > 90 && Date.now() - s.t < 600) p.onAllApps();
      }}
      // PC: rolar a roda do mouse para baixo abre a gaveta (no celular é deslizar para cima)
      onWheel={p.desktop ? (e) => { if (e.deltaY > 40 && !sortBusy()) p.onAllApps(); } : undefined}
    >
      <Clock />
      {dragging && (
        <div className="drop-zone drop-zone-top" data-drop-zone="drawer">
          Solte aqui para mandar {dragLabel ? `${dragLabel} ` : ''}para a gaveta
        </div>
      )}

      <div className="home-scroll">
        <div className="home-grid home-list" data-sort-list="top" data-sort-group="home">
          {top}
        </div>
        {p.loading && <div className="home-hint">Carregando apps…</div>}
      </div>

      <nav
        className="dock home-list"
        data-sort-list="dock"
        data-sort-group="home"
        style={p.desktop ? { gridTemplateColumns: `repeat(${Math.max(1, dock.length)}, 96px)` } : { gridTemplateColumns: `repeat(${Math.max(4, dock.length)}, minmax(0, 1fr))` }}
      >
        {dock}
      </nav>
      {panic && <PanicSheet onClose={() => setPanic(false)} />}
    </div>
  );
}
