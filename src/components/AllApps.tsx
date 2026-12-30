import { useMemo, useState, type ReactNode } from 'react';
import type { AppEntry } from '../native/launcher';
import { AppTile } from './AppTile';
import { moveInList, useSortable } from './sortable';

/** Chave de um app na ordem da gaveta. */
export const drawerKey = (a: AppEntry) => a.packageName + '/' + a.activity;

interface Props {
  apps: AppEntry[];
  favorites: Set<string>;
  onOpen: (a: AppEntry) => void;
  onMenu: (a: AppEntry) => void;
  onClose: () => void;
  /** Nova ordem da gaveta (chaves drawerKey), ao arrastar. */
  onOrder?: (keys: string[]) => void;
  /** Item arrastado para a área "Tela inicial" ("a:<pacote>" ou id de um extra). */
  onToHome?: (id: string) => void;
  /** Módulos e botões do Estoa que estão na gaveta (vêm primeiro). */
  extras?: { id: string; label: string; icon: ReactNode; onOpen: () => void }[];
  /** Texto da gaveta vazia (PC: só tem os itens do Estoa). */
  emptyText?: string;
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Gaveta com todos os apps e busca. */
export function AllApps({ apps, favorites, onOpen, onMenu, onClose, onOrder, onToHome, extras = [], emptyText }: Props) {
  const [q, setQ] = useState('');
  const [drag, setDrag] = useState<string | null>(null);
  const list = useMemo(() => {
    const n = norm(q.trim());
    return n ? apps.filter((a) => norm(a.label).includes(n)) : apps;
  }, [apps, q]);
  const searching = !!q.trim();
  const byKey = useMemo(() => new Map(apps.map((a) => [drawerKey(a), a])), [apps]);
  const sort = useSortable(
    'drawer',
    {
      // Com a busca aberta a lista está filtrada: só dá para subir, não reordenar.
      onMove: (id, over) => !searching && onOrder?.(moveInList(apps.map(drawerKey), id, over)),
      onDrop: (id, zone) => {
        const a = byKey.get(id);
        if (a && zone === 'home') onToHome?.('a:' + a.packageName);
      },
      onLongPress: (id) => {
        const a = byKey.get(id);
        if (a) onMenu(a);
      },
      onDragChange: setDrag,
    },
    !!onOrder,
  );
  // Módulos e botões do Estoa na gaveta: só sobem (não entram na ordem dos apps).
  const xSort = useSortable(
    'drawer-x',
    {
      onDrop: (id, zone) => zone === 'home' && onToHome?.(id),
      onDragChange: setDrag,
    },
    !!onToHome,
  );
  const xList = useMemo(() => {
    const n = norm(q.trim());
    return n ? extras.filter((x) => norm(x.label).includes(n)) : extras;
  }, [extras, q]);
  const dragApp = drag ? byKey.get(drag) : undefined;
  const dragExtra = drag ? extras.find((x) => x.id === drag) : undefined;
  return (
    <div className="panel">
      {(dragApp || dragExtra) && (
        <div className="drop-zone drop-zone-top" data-drop-zone="home">
          {dragApp && favorites.has(dragApp.packageName) ? 'Já está na tela inicial' : 'Solte aqui para subir para a tela inicial'}
        </div>
      )}
      <div className="panel-head">
        <input
          className="search"
          data-nav
          autoFocus
          placeholder={emptyText ? 'Buscar' : 'Buscar app'}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && list[0]) onOpen(list[0]);
          }}
        />
        <button className="text-btn" data-nav onClick={onClose}>
          Fechar
        </button>
      </div>
      <div className="grid">
        {xList.map((x) => (
          <button key={x.id} className="tile tile-estoa" data-nav {...(onToHome ? xSort(x.id) : {})} onClick={x.onOpen} onContextMenu={(e) => e.preventDefault()}>
            <span className="tile-icon">{x.icon}</span>
            <span className="tile-label">{x.label}</span>
          </button>
        ))}
        {list.map((a) => (
          <AppTile
            key={a.packageName + a.activity}
            app={a}
            favorite={favorites.has(a.packageName)}
            onOpen={onOpen}
            onMenu={onMenu}
            sort={onOrder ? sort(drawerKey(a)) : undefined}
          />
        ))}
        {!list.length && !xList.length && <div className="empty">{!searching && emptyText ? emptyText : 'Nenhum app com esse nome.'}</div>}
      </div>
    </div>
  );
}
