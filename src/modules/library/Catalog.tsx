import { useCallback, useEffect, useMemo, useState } from 'react';
import { Library, type DownloadItem, type ZimBook } from '../../native/library';
import { parseCatalog, flavourLabel, type CatalogEntry } from './catalog';
import { autoGroup, bytes, count, groupOrder } from './format';
import { SearchIcon } from '../icons';

const LANGS = [
  { code: 'por', label: 'Português' },
  { code: 'eng', label: 'Inglês' },
  { code: 'spa', label: 'Espanhol' },
];

/** Catálogo oficial do Kiwix: precisa de internet só para baixar. */
export function Catalog({ installed, onClose }: { installed: ZimBook[]; onClose: () => void }) {
  const [langCode, setLangCode] = useState('por');
  const [text, setText] = useState('');
  const [entries, setEntries] = useState<CatalogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [confirm, setConfirm] = useState<CatalogEntry | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    const q = new URLSearchParams({ lang: langCode, count: '-1' });
    Library.catalog({ query: q.toString() })
      .then((r) => live && setEntries(parseCatalog(r.xml, r.base)))
      .catch((e) => live && setError(String((e as Error).message ?? e)))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [langCode]);

  const poll = useCallback(async () => {
    const r = await Library.downloads().catch(() => ({ items: [] as DownloadItem[] }));
    setDownloads(r.items);
    return r.items.some((d) => d.status === 'running' || d.status === 'pending' || d.status === 'paused');
  }, []);
  useEffect(() => {
    let t: number | undefined;
    const tick = async () => { if (await poll()) t = window.setTimeout(tick, 2000); };
    tick();
    return () => clearTimeout(t);
  }, [poll]);

  const have = useMemo(() => new Set(installed.map((b) => b.fileName)), [installed]);
  const busy = useMemo(() => new Set(downloads.filter((d) => d.status !== 'failed' && d.status !== 'done').map((d) => d.fileName)), [downloads]);

  const groups = useMemo(() => {
    const q = text.trim().toLowerCase();
    const list = q
      ? entries.filter((e) => (e.title + ' ' + e.summary + ' ' + e.name).toLowerCase().includes(q))
      : entries;
    const m = new Map<string, CatalogEntry[]>();
    for (const e of list) {
      const g = autoGroup({ name: e.name, category: e.category, fileName: e.fileName, tags: e.tags });
      if (!m.has(g)) m.set(g, []);
      m.get(g)!.push(e);
    }
    for (const l of m.values()) l.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR') || a.size - b.size);
    return [...m.entries()].sort((a, b) => groupOrder(a[0]) - groupOrder(b[0]));
  }, [entries, text]);

  const start = async (e: CatalogEntry) => {
    setConfirm(null);
    try {
      await Library.download({ url: e.url, title: e.title });
      const loop = async () => { if (await poll()) setTimeout(loop, 2000); };
      loop();
    } catch (err) {
      setError(String((err as Error).message ?? err));
    }
  };

  return (
    <div className="panel lib">
      <div className="panel-head">
        <div className="panel-title">Catálogo do Kiwix</div>
        <button className="text-btn" data-nav autoFocus onClick={onClose}>Pronto</button>
      </div>
      <div className="lib-langs">
        {LANGS.map((l) => (
          <button key={l.code} data-nav className={'lib-pill' + (l.code === langCode ? ' on' : '')} onClick={() => setLangCode(l.code)}>
            {l.label}
          </button>
        ))}
      </div>
      <label className="lib-search">
        <SearchIcon />
        <input data-nav value={text} onChange={(e) => setText(e.target.value)} placeholder="Filtrar: wikipedia, medicina, receitas…" />
      </label>

      <div className="lib-body">
        {downloads.filter((d) => d.status !== 'done').length > 0 && (
          <section className="lib-section">
            <h2>Baixando</h2>
            {downloads.filter((d) => d.status !== 'done').map((d) => (
              <div key={d.id} className="lib-row">
                <span className="lib-row-text">
                  <span>{d.title}</span>
                  <small>
                    {d.status === 'failed' ? 'Falhou' : d.status === 'paused' ? 'Pausado (esperando rede)' : d.status === 'pending' ? 'Na fila' :
                      `${bytes(d.done)} de ${bytes(d.total)}${d.total ? ` · ${Math.floor((d.done / d.total) * 100)}%` : ''}`}
                  </small>
                  {d.total > 0 && <span className="lib-bar-track"><span style={{ width: `${(d.done / d.total) * 100}%` }} /></span>}
                </span>
                {d.status !== 'failed' && (
                  <button className="text-btn" data-nav onClick={async () => { await Library.cancelDownload({ id: d.id }); poll(); }}>Cancelar</button>
                )}
              </div>
            ))}
          </section>
        )}

        {error && <div className="lib-error">{error}</div>}
        {loading && <div className="empty">Lendo o catálogo…</div>}
        {!loading && !error && groups.length === 0 && <div className="empty">Nada encontrado.</div>}

        {groups.map(([g, list]) => (
          <section key={g} className="lib-section">
            <h2>{g} <span>{list.length}</span></h2>
            <div className="lib-cards">
              {(open.has(g) ? list : list.slice(0, 30)).map((e) => {
                const ok = have.has(e.fileName);
                const going = busy.has(e.fileName);
                return (
                  <div key={e.id} className="lib-card static">
                    <span className="lib-cover">{e.icon ? <img src={e.icon} alt="" loading="lazy" /> : <span>{e.title.slice(0, 1)}</span>}</span>
                    <span className="lib-card-text">
                      <span className="lib-card-title">{e.title}</span>
                      {e.summary && <span className="lib-card-desc">{e.summary}</span>}
                      <span className="lib-card-meta">
                        {[flavourLabel(e.flavour), e.articles ? `${count(e.articles)} artigos` : '', bytes(e.size), e.updated].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <button className="lib-get" data-nav disabled={ok || going} onClick={() => setConfirm(e)}>
                      {ok ? 'Tenho' : going ? 'Baixando' : 'Baixar'}
                    </button>
                  </div>
                );
              })}
            </div>
            {list.length > 30 && !open.has(g) && (
              <button className="text-btn" data-nav onClick={() => setOpen(new Set([...open, g]))}>Ver todos os {list.length}</button>
            )}
          </section>
        ))}
      </div>

      {confirm && (
        <div className="scrim" onClick={() => setConfirm(null)}>
          <div className="sheet" onClick={(ev) => ev.stopPropagation()}>
            <div className="sheet-title">{confirm.title}</div>
            <p className="lib-confirm">
              {bytes(confirm.size)} · {confirm.fileName}
              <br />
              Use Wi-Fi para arquivos grandes. O download continua com a tela desligada.
            </p>
            <button className="sheet-item" data-nav autoFocus onClick={() => start(confirm)}>Baixar agora</button>
            <button className="sheet-item muted" data-nav onClick={() => setConfirm(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}
