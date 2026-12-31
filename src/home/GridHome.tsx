import { useEffect, useState } from 'react';
import type { AppEntry } from '../native/launcher';
import type { EstoaModule } from '../modules/types';
import { AppTile } from '../components/AppTile';
import { moveInList, useSortable } from '../components/sortable';
import { IconButton, estoaItem } from './HomeScreen';
import { FolderTile, type Folder } from './FolderUI';
import { useWall, wallProps } from '../modules/messages/wallpaper';
import { PanicSheet } from '../components/PanicSheet';
import { GearIcon } from '../modules/icons';

interface Props {
  /** Ordem já montada: módulos, botões e pastas (sem os que estão dentro de pastas). Sem apps do celular. */
  order: string[];
  apps: Map<string, AppEntry>;
  folders: Record<string, Folder>;
  glass: boolean;
  onOrder: (ids: string[]) => void;
  onOpenApp: (a: AppEntry) => void;
  onAppMenu: (a: AppEntry) => void;
  onOpenModule: (m: EstoaModule) => void;
  onOpenFolder: (fid: string) => void;
  /** Segurar um item do Estoa: "Pôr numa pasta". */
  onItemMenu: (id: string) => void;
  onSettings: () => void;
}

/**
 * Quando o Estoa não é a tela inicial padrão (pedido dele em 30/12): sem relógio
 * nem barra, só uma grade com o que é do Estoa (módulos, Ajustes, Pânico e pastas).
 * Os apps do celular só aparecem quando ele é a tela inicial (31/12). Segurar e
 * arrastar muda a ordem, que fica salva separada da tela inicial.
 */
export function GridHome(p: Props) {
  const wall = wallProps(useWall('home'));
  const [panic, setPanic] = useState(false);
  useEffect(() => {
    if (!panic) return;
    const onBack = (e: Event) => {
      e.preventDefault();
      setPanic(false);
    };
    window.addEventListener('estoaback', onBack);
    return () => window.removeEventListener('estoaback', onBack);
  }, [panic]);

  const sort = useSortable('grid', {
    onMove: (id, over) => p.onOrder(moveInList(p.order, id, over)),
    onLongPress: (id) => {
      if (id.startsWith('a:')) {
        const a = p.apps.get(id.slice(2));
        if (a) p.onAppMenu(a);
      } else if (!id.startsWith('f:')) p.onItemMenu(id);
    },
  });
  const sys: Record<string, () => void> = { settings: p.onSettings, panic: () => setPanic(true) };

  return (
    <div className={'grid-home ' + wall.className + (p.glass ? ' glass' : '')} style={wall.style}>
      <header className="grid-head">
        <span className="grid-title">Estoa</span>
        <button className="icon-btn" data-nav aria-label="Ajustes" onClick={p.onSettings}><GearIcon /></button>
      </header>
      <div className="grid-scroll">
        <div className="home-grid grid-all" data-sort-list="grid" data-sort-group="grid">
          {p.order.map((id) => {
            const bind = sort(id);
            if (id.startsWith('f:')) {
              const f = p.folders[id];
              return f ? <FolderTile key={id} folder={f} apps={p.apps} onOpen={() => p.onOpenFolder(id)} sort={bind} /> : null;
            }
            if (id.startsWith('a:')) {
              const a = p.apps.get(id.slice(2));
              return a ? <AppTile key={id} app={a} favorite={false} onOpen={p.onOpenApp} onMenu={p.onAppMenu} sort={bind} /> : null;
            }
            const it = estoaItem(id);
            if (!it) return null;
            const onClick = it.mod ? () => p.onOpenModule(it.mod!) : sys[id.slice(2)];
            return onClick ? <IconButton key={id} icon={it.icon} label={it.label} sort={bind} onClick={onClick} /> : null;
          })}
        </div>
      </div>
      {panic && <PanicSheet onClose={() => setPanic(false)} />}
    </div>
  );
}
