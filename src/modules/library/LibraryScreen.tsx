import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { takeSection } from '../../settingsLink';
import { Library, type ZimBook } from '../../native/library';
import { Sheet, SheetItem } from '../../components/Sheet';
import { SearchIcon } from '../icons';
import { autoGroup, bytes, count, groupOrder, lang } from './format';
import { Reader } from './Reader';
import { Sources } from './Sources';
import { Catalog } from './Catalog';
import './library.css';

type View =
  | { kind: 'home' }
  | { kind: 'reader'; book: ZimBook; path?: string }
  | { kind: 'sources' }
  | { kind: 'catalog' };

const PREFS = 'estoa.library';
interface Prefs { groups: Record<string, string>; recent: string[] }
function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}');
    return { groups: p.groups ?? {}, recent: p.recent ?? [] };
  } catch {
    return { groups: {}, recent: [] };
  }
}

/** Tela da Biblioteca: página inicial por grupos, leitor, pastas e catálogo. */
export function LibraryScreen({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<View>(() => (takeSection('library') ? { kind: 'sources' } : { kind: 'home' }));
  const [books, setBooks] = useState<ZimBook[]>([]);
  const [origin, setOrigin] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [menu, setMenu] = useState<ZimBook | null>(null);
  const [regroup, setRegroup] = useState<ZimBook | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<{ book: ZimBook; title: string; path: string }[]>([]);
  const backRef = useRef<(() => boolean) | null>(null);

  const save = (p: Prefs) => {
    setPrefs(p);
    localStorage.setItem(PREFS, JSON.stringify(p));
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await Library.list();
      setBooks(r.books);
      setOrigin(r.origin);
      setError('');
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // Voltar do Android: sai da subtela antes de fechar a Biblioteca.
  useEffect(() => {
    const onBack = (e: Event) => {
      if (backRef.current?.()) { e.preventDefault(); return; }
      if (menu || regroup) { setMenu(null); setRegroup(null); e.preventDefault(); return; }
      if (view.kind !== 'home') { setView({ kind: 'home' }); e.preventDefault(); return; }
      if (query) { setQuery(''); e.preventDefault(); }
    };
    window.addEventListener('estoaback', onBack);
    return () => window.removeEventListener('estoaback', onBack);
  }, [view.kind, menu, regroup, query]);

  const groupOf = useCallback((b: ZimBook) => prefs.groups[b.id] || autoGroup(b), [prefs.groups]);

  const sections = useMemo(() => {
    const m = new Map<string, ZimBook[]>();
    for (const b of books) {
      const g = groupOf(b);
      if (!m.has(g)) m.set(g, []);
      m.get(g)!.push(b);
    }
    for (const l of m.values()) l.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
    return [...m.entries()].sort((a, b) => groupOrder(a[0]) - groupOrder(b[0]) || a[0].localeCompare(b[0], 'pt-BR'));
  }, [books, groupOf]);

  const recent = useMemo(
    () => prefs.recent.map((id) => books.find((b) => b.id === id)).filter((b): b is ZimBook => !!b).slice(0, 4),
    [prefs.recent, books],
  );

  // Busca rápida por título em todos os livros.
  useEffect(() => {
    const q = query.trim();
    if (!q) { setHits([]); return; }
    let live = true;
    const t = setTimeout(async () => {
      const all = await Promise.all(
        books.map((b) => Library.suggest({ id: b.id, text: q, limit: 4 }).then((r) => r.results.map((h) => ({ book: b, ...h }))).catch(() => [])),
      );
      if (live) setHits(all.flat());
    }, 220);
    return () => { live = false; clearTimeout(t); };
  }, [query, books]);

  const open = (book: ZimBook, path?: string) => {
    save({ ...prefs, recent: [book.id, ...prefs.recent.filter((x) => x !== book.id)].slice(0, 8) });
    setMenu(null);
    setView({ kind: 'reader', book, path });
  };

  if (view.kind === 'reader') {
    return (
      <Reader
        book={view.book}
        origin={origin}
        startPath={view.path}
        backRef={backRef}
        onClose={() => { backRef.current = null; setView({ kind: 'home' }); }}
      />
    );
  }
  if (view.kind === 'sources') {
    return <Sources onClose={() => { setView({ kind: 'home' }); refresh(); }} />;
  }
  if (view.kind === 'catalog') {
    return <Catalog installed={books} onClose={() => { setView({ kind: 'home' }); refresh(); }} />;
  }

  const groupsInUse = [...new Set([...sections.map(([g]) => g), ...Object.values(prefs.groups)])];

  return (
    <div className="panel lib">
      <div className="panel-head">
        <div className="panel-title">Biblioteca</div>
        <button className="text-btn" data-nav onClick={() => setView({ kind: 'catalog' })}>Baixar</button>
        <button className="text-btn" data-nav onClick={() => setView({ kind: 'sources' })}>Pastas</button>
        <button className="text-btn" data-nav autoFocus onClick={onClose}>Fechar</button>
      </div>

      {books.length > 0 && (
        <label className="lib-search">
          <SearchIcon />
          <input
            data-nav
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Buscar em ${books.length === 1 ? books[0].title : `${books.length} livros`}`}
            enterKeyHint="search"
          />
        </label>
      )}

      <div className="lib-body">
        {error && <div className="lib-error">{error}</div>}

        {query.trim() ? (
          <div className="lib-hits">
            {hits.length === 0 && <div className="empty">Nada com esse título. Abra um livro e use a busca no texto.</div>}
            {hits.map((h, i) => (
              <button key={h.book.id + h.path + i} className="lib-hit" data-nav onClick={() => open(h.book, h.path)}>
                <span className="lib-hit-title">{h.title}</span>
                <span className="lib-hit-book">{h.book.title}</span>
              </button>
            ))}
          </div>
        ) : loading && !books.length ? (
          <div className="empty">Abrindo a biblioteca…</div>
        ) : !books.length ? (
          <div className="lib-welcome">
            <div className="lib-welcome-title">Sua biblioteca está vazia</div>
            <p>Use arquivos ZIM do Kiwix: Wikipédia, dicionários, livros e cursos que funcionam sem internet.</p>
            <button className="lib-cta" data-nav onClick={() => setView({ kind: 'sources' })}>Escolher pasta com arquivos ZIM</button>
            <button className="lib-cta ghost" data-nav onClick={() => setView({ kind: 'catalog' })}>Baixar do catálogo do Kiwix</button>
          </div>
        ) : (
          <>
            {recent.length > 0 && (
              <section className="lib-section">
                <h2>Continuar lendo</h2>
                <div className="lib-recent">
                  {recent.map((b) => (
                    <button key={b.id} className="lib-chip" data-nav onClick={() => open(b)}>
                      <Cover book={b} small />
                      <span>{b.title}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {sections.map(([g, list]) => (
              <section key={g} className="lib-section">
                <h2>{g} <span>{list.length}</span></h2>
                <div className="lib-cards">
                  {list.map((b) => (
                    <BookCard key={b.id} book={b} onOpen={() => open(b)} onMenu={() => setMenu(b)} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>

      {menu && (
        <Sheet title={menu.title} onClose={() => setMenu(null)}>
          <SheetItem onClick={() => open(menu)}>Abrir</SheetItem>
          <SheetItem onClick={async () => { const r = await Library.random({ id: menu.id }).catch(() => null); open(menu, r?.path); }}>
            Página aleatória
          </SheetItem>
          <SheetItem onClick={() => { setRegroup(menu); setMenu(null); }}>Mudar de grupo</SheetItem>
          {menu.deletable && (
            <SheetItem muted onClick={async () => { await Library.deleteBook({ id: menu.id }); setMenu(null); refresh(); }}>
              Apagar do aparelho ({bytes(menu.size)})
            </SheetItem>
          )}
          <div className="sheet-foot">
            {[menu.fileName, menu.sourceLabel, menu.date, menu.fulltext ? 'busca no texto' : 'busca só por título'].filter(Boolean).join(' · ')}
          </div>
        </Sheet>
      )}

      {regroup && (
        <GroupSheet
          current={groupOf(regroup)}
          auto={autoGroup(regroup)}
          groups={groupsInUse}
          onClose={() => setRegroup(null)}
          onPick={(g) => {
            const groups = { ...prefs.groups };
            if (!g || g === autoGroup(regroup)) delete groups[regroup.id];
            else groups[regroup.id] = g;
            save({ ...prefs, groups });
            setRegroup(null);
          }}
        />
      )}
    </div>
  );
}

function Cover({ book, small }: { book: ZimBook; small?: boolean }) {
  return (
    <span className={'lib-cover' + (small ? ' small' : '')}>
      {book.favicon ? <img src={book.favicon} alt="" /> : <span>{book.title.slice(0, 1)}</span>}
    </span>
  );
}

function BookCard({ book, onOpen, onMenu }: { book: ZimBook; onOpen: () => void; onMenu: () => void }) {
  const timer = useRef<number | undefined>(undefined);
  const meta = [lang(book.language), book.articles ? `${count(book.articles)} artigos` : '', bytes(book.size)].filter(Boolean).join(' · ');
  return (
    <button
      className="lib-card"
      data-nav
      onClick={onOpen}
      onContextMenu={(e) => { e.preventDefault(); onMenu(); }}
      onTouchStart={() => { timer.current = window.setTimeout(onMenu, 550); }}
      onTouchEnd={() => clearTimeout(timer.current)}
      onTouchMove={() => clearTimeout(timer.current)}
    >
      <Cover book={book} />
      <span className="lib-card-text">
        <span className="lib-card-title">{book.title}</span>
        {book.description && <span className="lib-card-desc">{book.description}</span>}
        <span className="lib-card-meta">{meta}</span>
      </span>
    </button>
  );
}

function GroupSheet(props: { current: string; auto: string; groups: string[]; onPick: (g: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const list = [...new Set([props.auto, ...props.groups])];
  return (
    <Sheet title="Mudar de grupo" onClose={props.onClose}>
      {list.map((g) => (
        <SheetItem key={g} muted={g !== props.current} onClick={() => props.onPick(g)}>
          {g === props.current ? `✓ ${g}` : g}
          {g === props.auto ? ' (automático)' : ''}
        </SheetItem>
      ))}
      <form className="lib-newgroup" onSubmit={(e) => { e.preventDefault(); if (name.trim()) props.onPick(name.trim()); }}>
        <input className="search" data-nav value={name} onChange={(e) => setName(e.target.value)} placeholder="Novo grupo" />
        <button className="text-btn" data-nav type="submit">Criar</button>
      </form>
    </Sheet>
  );
}
