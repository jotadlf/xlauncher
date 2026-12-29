import { useMemo, useState } from 'react';
import type { AppEntry } from '../native/launcher';
import { AppTile } from './AppTile';

interface Props {
  apps: AppEntry[];
  favorites: Set<string>;
  onOpen: (a: AppEntry) => void;
  onMenu: (a: AppEntry) => void;
  onClose: () => void;
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Gaveta com todos os apps e busca. */
export function AllApps({ apps, favorites, onOpen, onMenu, onClose }: Props) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const n = norm(q.trim());
    return n ? apps.filter((a) => norm(a.label).includes(n)) : apps;
  }, [apps, q]);
  return (
    <div className="panel">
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
          <AppTile key={a.packageName + a.activity} app={a} favorite={favorites.has(a.packageName)} onOpen={onOpen} onMenu={onMenu} />
        ))}
        {!list.length && <div className="empty">Nenhum app com esse nome.</div>}
      </div>
    </div>
  );
}
