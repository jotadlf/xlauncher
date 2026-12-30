import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppEntry } from '../native/launcher';
import { AppIcon, systemIcons, bunkerIcons } from './appIcons';
import { estoaItem } from './HomeScreen';
import type { SortBind } from '../components/sortable';
import { useWall, wallProps } from '../modules/messages/wallpaper';

export interface Folder {
  name: string;
  items: string[];
}

/** Miniatura de um item (para o ícone da pasta). */
function Mini({ id, apps }: { id: string; apps: Map<string, AppEntry> }) {
  if (id.startsWith('a:')) {
    const a = apps.get(id.slice(2));
    return a?.icon ? <img src={a.icon} alt="" draggable={false} /> : <span className="mini-letter">{a?.label.slice(0, 1) ?? '?'}</span>;
  }
  const k = id.slice(2);
  const spec = id.startsWith('m:') ? bunkerIcons[k] : systemIcons[k as keyof typeof systemIcons];
  return spec ? <span className="mini-estoa" style={{ background: spec.bg }}>{spec.glyph}</span> : <span className="mini-letter">?</span>;
}

/** Pasta na grade: até 4 miniaturas e o nome. */
export function FolderTile({ folder, apps, onOpen, sort }: { folder: Folder; apps: Map<string, AppEntry>; onOpen: () => void; sort?: SortBind }) {
  return (
    <button className="home-app folder-tile" data-nav {...sort} onClick={onOpen} onContextMenu={(e) => e.preventDefault()}>
      <span className="app-icon folder-icon">
        {folder.items.slice(0, 4).map((id) => (
          <span key={id} className="folder-mini"><Mini id={id} apps={apps} /></span>
        ))}
      </span>
      <span className="home-app-label">{folder.name}</span>
    </button>
  );
}

interface ViewProps {
  folder: Folder;
  apps: Map<string, AppEntry>;
  /** Todos os itens que podem entrar (módulos, botões e apps), para "Adicionar". */
  candidates: string[];
  onOpenItem: (id: string) => void;
  onAppMenu: (a: AppEntry) => void;
  onRename: (name: string) => void;
  onRemove: (id: string) => void;
  onAdd: (ids: string[]) => void;
  onDissolve: () => void;
  onClose: () => void;
}

function label(id: string, apps: Map<string, AppEntry>) {
  return id.startsWith('a:') ? apps.get(id.slice(2))?.label ?? 'App removido' : estoaItem(id)?.label ?? id;
}

function Icon({ id, apps }: { id: string; apps: Map<string, AppEntry> }): ReactNode {
  if (id.startsWith('a:')) {
    const a = apps.get(id.slice(2));
    return (
      <span className="tile-icon">
        {a?.icon ? <img src={a.icon} alt="" draggable={false} /> : <span className="tile-letter">{a?.label.slice(0, 1) ?? '?'}</span>}
      </span>
    );
  }
  const it = estoaItem(id);
  return it?.icon ?? <AppIcon spec={{ bg: '#333', glyph: null }} />;
}

/** Pasta aberta: fundo de vidro (o papel de parede desfocado), itens, renomear, tirar, adicionar. */
export function FolderView(p: ViewProps) {
  const wall = wallProps(useWall('home'), { blur: true });
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(p.folder.name);
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  useEffect(() => {
    const onBack = (e: Event) => {
      e.preventDefault();
      if (adding) setAdding(false);
      else p.onClose();
    };
    window.addEventListener('estoaback', onBack);
    return () => window.removeEventListener('estoaback', onBack);
  }, [adding, p]);
  const rest = useMemo(() => p.candidates.filter((x) => !p.folder.items.includes(x)), [p.candidates, p.folder.items]);
  const save = () => {
    if (name.trim() && name.trim() !== p.folder.name) p.onRename(name.trim());
    setEdit(false);
  };
  return (
    <div className={'folder-view ' + wall.className} style={wall.style} onClick={p.onClose}>
      <div className="folder-card glass-card" onClick={(e) => e.stopPropagation()}>
        {edit ? (
          <input className="folder-name-input" data-nav autoFocus value={name} maxLength={30} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} onBlur={save} />
        ) : (
          <button className="folder-name" data-nav onClick={() => setEdit(true)}>{p.folder.name}</button>
        )}
        {adding ? (
          <>
            <div className="folder-pick">
              {rest.map((id) => (
                <label key={id} className="folder-pick-row">
                  <input type="checkbox" checked={pick.includes(id)} onChange={() => setPick((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))} />
                  <span>{label(id, p.apps)}</span>
                </label>
              ))}
              {rest.length === 0 && <p className="folder-hint">Não sobrou nada para pôr aqui.</p>}
            </div>
            <div className="folder-actions">
              <button className="folder-btn" data-nav onClick={() => { setAdding(false); setPick([]); }}>Cancelar</button>
              <button className="folder-btn primary" data-nav disabled={!pick.length} onClick={() => { p.onAdd(pick); setPick([]); setAdding(false); }}>
                Adicionar {pick.length || ''}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="folder-grid">
              {p.folder.items.map((id) => (
                <div key={id} className="folder-cell">
                  <button
                    className="home-app"
                    data-nav
                    onClick={() => (edit ? p.onRemove(id) : p.onOpenItem(id))}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      const a = id.startsWith('a:') ? p.apps.get(id.slice(2)) : undefined;
                      if (a) p.onAppMenu(a);
                    }}
                  >
                    <Icon id={id} apps={p.apps} />
                    <span className="home-app-label">{label(id, p.apps)}</span>
                  </button>
                  {edit && <span className="folder-remove" aria-hidden>−</span>}
                </div>
              ))}
            </div>
            <div className="folder-actions">
              {edit ? (
                <>
                  <button className="folder-btn" data-nav onClick={p.onDissolve}>Desfazer pasta</button>
                  <button className="folder-btn primary" data-nav onClick={save}>Pronto</button>
                </>
              ) : (
                <>
                  <button className="folder-btn" data-nav onClick={() => setAdding(true)}>Adicionar</button>
                  <button className="folder-btn" data-nav onClick={() => setEdit(true)}>Editar</button>
                </>
              )}
            </div>
            {edit && <p className="folder-hint">Toque num item para tirar da pasta. Toque no nome para renomear.</p>}
          </>
        )}
      </div>
    </div>
  );
}
