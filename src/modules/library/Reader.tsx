import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Library, pageUrl, type Hit, type ZimBook } from '../../native/library';
import { Sheet, SheetItem } from '../../components/Sheet';
import { SearchIcon } from '../icons';
import { isDesktop } from '../../platform';

interface Props {
  book: ZimBook;
  origin: string;
  startPath?: string;
  backRef: MutableRefObject<(() => boolean) | null>;
  onClose: () => void;
}

/** Leitor: a página do ZIM roda num iframe de outra origem, sem acesso ao app. */
export function Reader({ book, origin, startPath, backRef, onClose }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState(() => pageUrl(origin, book.id, startPath ?? ''));
  const [title, setTitle] = useState(book.title);
  const [loading, setLoading] = useState(true);
  const stack = useRef<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [external, setExternal] = useState<string | null>(null);

  const cmd = (estoaCmd: string) => frame.current?.contentWindow?.postMessage({ estoaCmd }, origin);

  const go = useCallback((path: string) => {
    setSearchOpen(false);
    setLoading(true);
    // Muda o src com um marcador para recarregar mesmo se for a mesma página.
    setSrc(pageUrl(origin, book.id, path) + (path ? '' : `#${Date.now()}`));
  }, [origin, book.id]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const d = e.data as { estoa?: number; type?: string; title?: string; url?: string; href?: string };
      if (!d || d.estoa !== 1) return;
      if (d.type === 'page' && d.url) {
        setLoading(false);
        setTitle(d.title || book.title);
        const s = stack.current;
        if (s.length > 1 && s[s.length - 2] === d.url) s.pop();
        else if (s[s.length - 1] !== d.url) s.push(d.url);
      } else if (d.type === 'external' && typeof d.href === 'string' && /^(https?|mailto|tel|geo):/i.test(d.href)) {
        // Só links comuns: um ZIM não pode mandar javascript: para a tela do app
        setExternal(d.href);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [origin, book.title]);

  const back = useCallback(() => {
    if (external) { setExternal(null); return true; }
    if (searchOpen) { setSearchOpen(false); return true; }
    if (stack.current.length > 1) { cmd('back'); return true; }
    onClose();
    return true;
  }, [external, searchOpen, onClose]);

  useEffect(() => {
    backRef.current = back;
  }, [back, backRef]);

  return (
    <div className="panel lib-reader">
      <div className="lib-bar">
        <button className="icon-btn" data-nav aria-label="Voltar" onClick={back}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m15 5-7 7 7 7" /></svg>
        </button>
        <div className="lib-bar-title">
          <span>{title}</span>
          <small>{book.title}</small>
        </div>
        <button className="icon-btn" data-nav aria-label="Buscar" onClick={() => setSearchOpen(true)}>
          <SearchIcon />
        </button>
        <button className="icon-btn" data-nav aria-label="Página aleatória" onClick={async () => {
          const r = await Library.random({ id: book.id }).catch(() => null);
          if (r?.path) go(r.path);
        }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r="1" fill="currentColor" /><circle cx="15" cy="15" r="1" fill="currentColor" /><circle cx="15" cy="9" r="1" fill="currentColor" /><circle cx="9" cy="15" r="1" fill="currentColor" /></svg>
        </button>
        <button className="icon-btn" data-nav aria-label="Início do livro" onClick={() => go('')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 11 12 4l8 7" /><path d="M6 10v10h12V10" /></svg>
        </button>
        <button className="icon-btn" data-nav aria-label="Fechar livro" onClick={onClose}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      {loading && <div className="lib-progress" />}
      <iframe
        ref={frame}
        className="lib-frame"
        src={src}
        title={book.title}
        // O ZIM roda na origem dele (zim.estoa.invalid), sem acesso ao app nem à tela de cima.
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        onLoad={() => setLoading(false)}
      />
      {searchOpen && <SearchSheet book={book} onPick={go} onClose={() => setSearchOpen(false)} />}
      {external && (
        <Sheet title="Link para a internet" onClose={() => setExternal(null)}>
          <div className="lib-ext">{external}</div>
          <SheetItem onClick={async () => {
            const u = external;
            setExternal(null);
            if (!/^(https?|mailto|tel|geo):/i.test(u)) return;
            if (isDesktop) {
              const { openUrl } = await import('@tauri-apps/plugin-opener');
              openUrl(u).catch(() => {});
            } else window.location.href = u;
          }}>Abrir no navegador</SheetItem>
          <SheetItem muted onClick={() => setExternal(null)}>Ficar aqui</SheetItem>
        </Sheet>
      )}
    </div>
  );
}

/** Texto puro do trecho da busca. DOMParser não carrega imagens nem roda scripts do ZIM. */
function strip(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
}

function SearchSheet({ book, onPick, onClose }: { book: ZimBook; onPick: (p: string) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [titles, setTitles] = useState<Hit[]>([]);
  const [full, setFull] = useState<{ total: number; results: Hit[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    setFull(null);
    const q = text.trim();
    if (!q) { setTitles([]); return; }
    let live = true;
    const t = setTimeout(() => {
      Library.suggest({ id: book.id, text: q, limit: 12 }).then((r) => live && setTitles(r.results)).catch(() => {});
    }, 180);
    return () => { live = false; clearTimeout(t); };
  }, [text, book.id]);

  const fullSearch = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      setFull(await Library.search({ id: book.id, text: text.trim(), count: 40 }));
    } finally {
      setBusy(false);
    }
  };

  const list = full ? full.results : titles;
  return (
    <div className="scrim lib-search-scrim" onClick={onClose}>
      <div className="lib-search-box" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={(e) => { e.preventDefault(); fullSearch(); }} className="lib-search">
          <SearchIcon />
          <input ref={input} data-nav value={text} onChange={(e) => setText(e.target.value)} placeholder={`Buscar em ${book.title}`} enterKeyHint="search" />
        </form>
        <div className="lib-search-list">
          {list.map((h, i) => (
            <button key={h.path + i} className="lib-hit" data-nav onClick={() => onPick(h.path)}>
              <span className="lib-hit-title">{h.title}</span>
              {h.snippet && <span className="lib-hit-snip">{strip(h.snippet)}</span>}
            </button>
          ))}
          {text.trim() && !full && (
            <button className="lib-hit more" data-nav onClick={fullSearch} disabled={busy}>
              {busy ? 'Buscando…' : book.fulltext ? `Buscar “${text.trim()}” no texto dos artigos` : 'Mais resultados por título'}
            </button>
          )}
          {full && <div className="lib-hint">{full.total ? `${full.total.toLocaleString('pt-BR')} resultados` : 'Nada encontrado.'}</div>}
        </div>
      </div>
    </div>
  );
}
