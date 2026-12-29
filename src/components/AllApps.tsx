import { useMemo, useState } from 'react';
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
  /** App arrastado para a área "Tela inicial". */
  onToHome?: (a: AppEntry) => void;
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Gaveta com todos os apps e busca. */
export function AllApps({ apps, favorites, onOpen, onMenu, onClose, onOrder, onToHome }: Props) {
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
        if (a && zone === 'home') onToHome?.(a);
      },
      onLongPress: (id) => {
        const a = byKey.get(id);
        if (a) onMenu(a);
      },
      onDragChange: setDrag,
    },
    !!onOrder,
  );
  const dragApp = drag ? byKey.get(drag) : undefined;
  return (
    <div className="panel">
      {dragApp && (
        <div className="drop-zone drop-zone-top" data-drop-zone="home">
          {favorites.has(dragApp.packageName) ? 'Já está na tela inicial' : 'Solte aqui para subir para a tela inicial'}
        </div>
      )}
      <div className="panel-head">
        <input
          className="search"
          data-nav
          autoFocus
          placeholder="Buscar app"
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
        {!list.length && <div className="empty">Nenhum app com esse nome.</div>}
      </div>
    </div>
  );
}
