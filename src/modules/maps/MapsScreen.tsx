import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { loadImage } from '../messages/images';
import { Messages } from '../../native/messages';
import './maps.css';
import { Sheet, SheetItem } from '../../components/Sheet';
import { isNative, Maps, mapsOf, watchLocation, type DownloadState, type Fix, type MapFile, type MapInfo } from './native';
import { buildStyle, transformRequest, registerLocalMaps } from './mapSource';
import catalogo, { urlDoMapa, type MapaCatalogo } from './catalogo';
import { loadPoints, loadView, savePoints, saveView, type SavedPoint } from './storage';
import { search, type Hit } from './search';

const mb = (n: number) => (n >= 1e9 ? (n / 1073741824).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB');

export default function MapsScreen({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<MapInfo | null>(null);
  const [webFile, setWebFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'mapa' | 'baixar'>('mapa');

  const refresh = useCallback(async () => {
    if (!isNative) {
      setInfo({ exists: false, size: 0 });
      return;
    }
    try {
      const i = await Maps.info();
      setInfo(i);
      if (i.download?.status === 'erro') setError('O download falhou. Confira a internet e tente de novo.');
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Enquanto baixa, atualiza o andamento.
  const downloading = !!info?.download && (info.download.status === 'baixando' || info.download.status === 'pausado');
  useEffect(() => {
    if (!downloading) return;
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [downloading, refresh]);

  const startDownload = async (m: MapaCatalogo) => {
    setError(null);
    try {
      await Maps.download({ url: urlDoMapa(m), id: m.id });
      await refresh();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  const pick = async () => {
    setError(null);
    if (!isNative) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.pmtiles';
      input.onchange = () => {
        if (input.files?.[0]) {
          setWebFile(input.files[0]);
          setView('mapa');
        }
      };
      input.click();
      return;
    }
    const sub = await Maps.addListener('copyProgress', (e) => setBusy('Copiando o mapa… ' + mb(e.done)));
    setBusy('Copiando o mapa…');
    try {
      await Maps.pickFile();
    } catch (e) {
      const err = e as { code?: string; message?: string };
      if (err.code !== 'CANCELED') setError(err.message ?? 'Erro ao copiar');
    } finally {
      sub.remove();
      setBusy(null);
      refresh();
    }
  };

  const remove = async (id: string) => {
    await Maps.remove({ id });
    refresh();
  };

  const files = mapsOf(info);
  const ids = files.map((f) => f.id).sort();
  const ready = !!webFile || files.length > 0;
  const showMap = ready && view === 'mapa';
  const mapKey = webFile ? webFile.name : ids.join(',') + ':' + files.reduce((t, f) => t + (f.updated ?? 0) + f.size, 0);

  return (
    <div className="panel maps-panel">
      <div className="panel-head">
        <div className="panel-title">Mapas</div>
        {ready && (
          <button className="text-btn" data-nav onClick={() => setView(showMap ? 'baixar' : 'mapa')}>
            {showMap ? 'Baixar mapas' : 'Ver mapa'}
          </button>
        )}
        <button className="text-btn" data-nav autoFocus={!ready} onClick={onClose}>
          Fechar
        </button>
      </div>

      {showMap ? (
        <MapView key={mapKey} ids={ids} file={webFile ?? undefined} />
      ) : (
        <Catalog
          files={files}
          download={downloading ? info?.download : undefined}
          busy={busy}
          error={error}
          canDownload={() => isNative}
          onDownload={startDownload}
          onCancel={() => Maps.cancelDownload().then(refresh)}
          onRemove={remove}
          onPick={pick}
        />
      )}
    </div>
  );
}

const GRUPOS = ['Mundo', 'Estados do Brasil', 'Outros países'];

function Catalog(p: {
  files: MapFile[];
  download?: DownloadState;
  busy: string | null;
  error: string | null;
  canDownload: (id: string) => boolean;
  onDownload: (m: MapaCatalogo) => void;
  onCancel: () => void;
  onRemove: (id: string) => void;
  onPick: () => void;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const have = new Map(p.files.map((f) => [f.id, f]));
  const known = new Set(catalogo.map((m) => m.id));
  const extras = p.files.filter((f) => !known.has(f.id));
  const total = p.files.reduce((t, f) => t + f.size, 0);
  const dl = p.download;

  const row = (m: MapaCatalogo) => {
    const f = have.get(m.id);
    const mine = dl && dl.id === m.id;
    return (
      <div className="card maps-row" key={m.id}>
        <div className="row-main">
          <div className="row-title">{m.nome}</div>
          <div className="row-sub">
            {f ? `No aparelho · ${mb(f.size)}` : m.size ? mb(m.size) : 'Tamanho aparece ao baixar'}
            {m.nota ? ` · ${m.nota}` : ''}
          </div>
          {mine && dl && <Progress d={dl} onCancel={p.onCancel} />}
        </div>
        {!mine &&
          (f ? (
            <button
              className={'text-btn' + (confirm === m.id ? ' danger' : '')}
              data-nav
              onClick={() => (confirm === m.id ? (setConfirm(null), p.onRemove(m.id)) : setConfirm(m.id))}
            >
              {confirm === m.id ? 'Apagar mesmo?' : 'Apagar'}
            </button>
          ) : (
            p.canDownload(m.id) && (
              <button className="btn" data-nav disabled={!!dl} onClick={() => p.onDownload(m)}>
                Baixar
              </button>
            )
          ))}
      </div>
    );
  };

  return (
    <div className="maps-setup">
      <div className="row-sub pad">
        Baixe com internet (Wi-Fi é melhor). Depois o mapa e o GPS funcionam sem internet. Os mapas baixados aparecem juntos: o mais detalhado
        vale onde houver.
        {total > 0 && ` No aparelho: ${mb(total)}.`}
      </div>
      {p.error && <div className="warn">{p.error}</div>}
      {GRUPOS.map((g) => (
        <div key={g} className="field">
          <div className="section">{g.toUpperCase()}</div>
          {catalogo.filter((m) => m.grupo === g).map(row)}
        </div>
      ))}
      <div className="field">
        <div className="section">OUTROS ARQUIVOS</div>
        {extras.map((f) => row({ id: f.id, nome: f.id, grupo: '', maxzoom: 0 }))}
        <div className="card">
          <div className="row-sub">Tem um arquivo .pmtiles no celular (de outro lugar ou feito no PC)? Copie para o Estoa.</div>
          {p.busy ? (
            <div className="row-sub">{p.busy}</div>
          ) : (
            <button className="btn ghost" data-nav onClick={p.onPick}>
              Escolher arquivo .pmtiles
            </button>
          )}
        </div>
      </div>
      <div className="row-sub pad">Dados: © colaboradores do OpenStreetMap (ODbL), no formato da Protomaps.</div>
    </div>
  );
}

function Progress({ d, onCancel }: { d: DownloadState; onCancel: () => void }) {
  const pct = d.total > 0 ? Math.floor((d.done / d.total) * 100) : 0;
  return (
    <div className="field">
      <div className="maps-bar">
        <div style={{ width: pct + '%' }} />
      </div>
      <div className="row-sub">
        {d.status === 'pausado' ? 'Pausado (esperando internet). ' : 'Baixando… '}
        {d.total > 0 ? `${mb(d.done)} de ${mb(d.total)}` : mb(d.done)}
      </div>
      <button className="text-btn danger" data-nav onClick={onCancel}>
        Cancelar
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- mapa

function MapView({ ids, file }: { ids: string[]; file?: File }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const meRef = useRef<Marker | null>(null);
  const pointMarkers = useRef<Marker[]>([]);
  const stopGps = useRef<(() => void) | null>(null);
  const follow = useRef(false);

  const [points, setPoints] = useState<SavedPoint[]>(loadPoints);
  const [fix, setFix] = useState<Fix | null>(null);
  const [gps, setGps] = useState<'off' | 'waiting' | 'on'>('off');
  const [gpsMsg, setGpsMsg] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [pending, setPending] = useState<{ lat: number; lon: number } | null>(null);
  const [selected, setSelected] = useState<SavedPoint | null>(null);
  const [name, setName] = useState('');
  const [showList, setShowList] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  // Cria o mapa
  useEffect(() => {
    registerLocalMaps(ids, file);
    const v = loadView();
    const map = new maplibregl.Map({
      container: box.current!,
      style: buildStyle(),
      center: v ? [v.lon, v.lat] : [-49.6, -16.0],
      zoom: v?.zoom ?? 6,
      minZoom: 1,
      attributionControl: { compact: true },
      transformRequest,
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.on('moveend', () => {
      const c = map.getCenter();
      saveView({ lat: c.lat, lon: c.lng, zoom: map.getZoom() });
    });
    map.on('dragstart', () => (follow.current = false));
    map.on('error', (e) => {
      const msg = String(e.error?.message ?? '');
      if (/pmtiles|header|archive|Invalid/i.test(msg)) setMapError('Não deu para abrir o arquivo do mapa: ' + msg);
    });

    // Segurar o dedo (ou botão direito) salva um ponto
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => timer && clearTimeout(timer);
    map.on('touchstart', (e) => {
      clear();
      if (e.originalEvent.touches.length !== 1) return;
      const at = e.lngLat;
      timer = setTimeout(() => setPending({ lat: at.lat, lon: at.lng }), 600);
    });
    map.on('touchmove', clear);
    map.on('touchend', clear);
    map.on('contextmenu', (e) => setPending({ lat: e.lngLat.lat, lon: e.lngLat.lng }));

    mapRef.current = map;
    return () => {
      clear();
      stopGps.current?.();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  // Marcadores dos pontos salvos
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    pointMarkers.current.forEach((m) => m.remove());
    pointMarkers.current = points.map((p) => {
      const el = document.createElement('button');
      el.className = 'maps-pin';
      el.title = p.name;
      el.onclick = (ev) => {
        ev.stopPropagation();
        setSelected(p);
      };
      return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lon, p.lat]).addTo(map);
    });
  }, [points]);

  // Pessoas que compartilham a localização pelas Mensagens (+ "Ver no mapa")
  const people = useRef<Marker[]>([]);
  const [peopleList, setPeopleList] = useState<PersonLoc[]>([]);
  const [showPeople, setShowPeople] = useState(false);
  const [person, setPerson] = useState<PersonLoc | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let live = true;
    const focusRaw = sessionStorage.getItem('estoa.maps.focus');
    sessionStorage.removeItem('estoa.maps.focus');
    const focus = focusRaw ? (JSON.parse(focusRaw) as { lat?: number; lon?: number; all?: boolean }) : null;
    if (focus && !focus.all && focus.lat != null && focus.lon != null) {
      follow.current = false;
      map.jumpTo({ center: [focus.lon, focus.lat], zoom: 15 });
    }
    let first = true;
    const load = () =>
      Messages.contacts()
        .then((r) => {
          if (!live) return;
          const list = r.contacts.filter((c) => c.loc).map((c) => ({ id: c.id, name: c.name, lat: c.loc!.lat, lon: c.loc!.lon, acc: c.loc!.acc, time: c.loc!.time, avatar: c.avatar }));
          setPeopleList(list);
          people.current.forEach((m) => m.remove());
          people.current = list.map((c) => {
            const el = document.createElement('button');
            el.className = 'maps-person';
            el.textContent = c.name.trim().charAt(0).toUpperCase();
            // Foto de perfil, quando a pessoa tem
            if (c.avatar)
              loadImage(c.avatar).then((u) => {
                if (!u) return;
                el.firstChild?.nodeType === 3 && el.removeChild(el.firstChild);
                // Só data: de imagem, e entre aspas: nada de CSS vindo de quem mandou a foto
                if (!/^data:image\/(jpeg|png|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(u)) return;
                el.style.backgroundImage = `url("${u}")`;
                el.classList.add('photo');
              });
            el.title = `${c.name} · ${agoText(c.time)}`;
            el.onclick = (ev) => {
              ev.stopPropagation();
              setPerson(c);
            };
            const label = document.createElement('span');
            label.className = 'maps-person-label';
            label.textContent = `${c.name} · ${agoText(c.time)}`;
            el.appendChild(label);
            return new maplibregl.Marker({ element: el }).setLngLat([c.lon, c.lat]).addTo(map);
          });
          // "Ver todos no mapa": enquadra todo mundo
          if (first && focus?.all && list.length) {
            follow.current = false;
            if (list.length === 1) map.jumpTo({ center: [list[0].lon, list[0].lat], zoom: 14 });
            else {
              const bounds = new maplibregl.LngLatBounds();
              list.forEach((c) => bounds.extend([c.lon, c.lat]));
              map.fitBounds(bounds, { padding: 80, maxZoom: 15, duration: 0 });
            }
          }
          first = false;
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [file]);

  // Posição do GPS
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fix) return;
    if (!meRef.current) {
      const el = document.createElement('div');
      el.className = 'maps-me';
      meRef.current = new maplibregl.Marker({ element: el }).setLngLat([fix.lon, fix.lat]).addTo(map);
    } else meRef.current.setLngLat([fix.lon, fix.lat]);
    if (follow.current) map.easeTo({ center: [fix.lon, fix.lat], zoom: Math.max(map.getZoom(), 15), duration: 500 });
  }, [fix]);

  const locate = async () => {
    follow.current = true;
    setGpsMsg(null);
    if (fix && mapRef.current) mapRef.current.easeTo({ center: [fix.lon, fix.lat], zoom: Math.max(mapRef.current.getZoom(), 15) });
    if (gps !== 'off') return;
    setGps('waiting');
    try {
      stopGps.current = await watchLocation(
        (f) => {
          setGps('on');
          setFix(f);
        },
        (m) => setGpsMsg(m),
      );
    } catch (e) {
      setGps('off');
      const err = e as { code?: string; message?: string };
      setGpsMsg(err.code === 'DENIED' ? 'Permita a localização para ver onde você está.' : (err.message ?? 'GPS indisponível'));
    }
  };

  // Busca
  useEffect(() => {
    setHits(q.trim().length >= 2 ? search(q, points, mapRef.current) : []);
  }, [q, points]);

  const centerOn = (c: PersonLoc) => {
    follow.current = false;
    mapRef.current?.easeTo({ center: [c.lon, c.lat], zoom: Math.max(mapRef.current.getZoom(), 15) });
  };

  const go = (h: Hit) => {
    follow.current = false;
    setQ('');
    setHits([]);
    (document.activeElement as HTMLElement | null)?.blur();
    mapRef.current?.flyTo({ center: [h.lon, h.lat], zoom: h.zoom });
  };

  const savePending = () => {
    if (!pending) return;
    const p: SavedPoint = { id: Date.now().toString(36), name: name.trim() || 'Ponto salvo', lat: pending.lat, lon: pending.lon };
    const next = [...points, p];
    setPoints(next);
    savePoints(next);
    setPending(null);
    setName('');
  };

  const removePoint = (p: SavedPoint) => {
    const next = points.filter((x) => x.id !== p.id);
    setPoints(next);
    savePoints(next);
    setSelected(null);
  };

  const zoom = (d: number) => mapRef.current?.easeTo({ zoom: mapRef.current.getZoom() + d, duration: 250 });

  const sorted = useMemo(() => [...points].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [points]);

  return (
    <div className="maps-wrap">
      <div ref={box} className="maps-map" />

      <div className="maps-top">
        <input
          className="input maps-search"
          placeholder="Buscar cidade, lugar ou ponto salvo"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          enterKeyHint="search"
          onKeyDown={(e) => e.key === 'Enter' && hits[0] && go(hits[0])}
        />
        {hits.length > 0 && (
          <div className="maps-hits">
            {hits.map((h, i) => (
              <button key={h.kind + h.name + i} className="maps-hit" data-nav onClick={() => go(h)}>
                <span>{h.name}</span>
                <span className="row-sub">{h.kind}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="maps-fabs">
        <button className="maps-fab" data-nav aria-label="Aproximar" onClick={() => zoom(1)}>+</button>
        <button className="maps-fab" data-nav aria-label="Afastar" onClick={() => zoom(-1)}>−</button>
        <button className="maps-fab" data-nav aria-label="Pontos salvos" onClick={() => setShowList(true)}>★</button>
        {peopleList.length > 0 && (
          <button className="maps-fab maps-fab-people" data-nav aria-label="Pessoas" onClick={() => setShowPeople(true)}>
            👥<span className="maps-fab-count">{peopleList.length}</span>
          </button>
        )}
        <button className={'maps-fab' + (gps === 'on' ? ' on' : gps === 'waiting' ? ' wait' : '')} data-nav aria-label="Minha posição" onClick={locate}>
          ◎
        </button>
      </div>

      {(gpsMsg || gps === 'waiting' || mapError) && (
        <div className="maps-toast">
          {mapError ?? gpsMsg ?? 'Procurando o GPS… a céu aberto é mais rápido.'}
          {gpsMsg && isNative && /desligada/.test(gpsMsg) && (
            <button className="text-btn" onClick={() => Maps.openLocationSettings()}>Ligar</button>
          )}
        </div>
      )}
      {fix && gps === 'on' && !gpsMsg && (
        <div className="maps-toast small">
          {fix.lat.toFixed(5)}, {fix.lon.toFixed(5)}
          {fix.accuracy ? ` · ±${Math.round(fix.accuracy)} m` : ''}
        </div>
      )}

      {pending && (
        <Sheet title={`Salvar ponto · ${pending.lat.toFixed(5)}, ${pending.lon.toFixed(5)}`} onClose={() => setPending(null)}>
          <div className="pad-sheet field">
            <input className="input" data-nav autoFocus placeholder="Nome (ex.: casa, água, ponto de encontro)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && savePending()} />
            <div className="btns">
              <button className="btn" data-nav onClick={savePending}>Salvar</button>
              <button className="btn ghost" data-nav onClick={() => setPending(null)}>Cancelar</button>
            </div>
          </div>
        </Sheet>
      )}

      {selected && (
        <Sheet title={`${selected.name} · ${selected.lat.toFixed(5)}, ${selected.lon.toFixed(5)}`} onClose={() => setSelected(null)}>
          <SheetItem onClick={() => { go({ kind: 'Ponto salvo', name: selected.name, lat: selected.lat, lon: selected.lon, zoom: 16 }); setSelected(null); }}>Centralizar</SheetItem>
          <SheetItem onClick={() => removePoint(selected)}>Apagar ponto</SheetItem>
        </Sheet>
      )}

      {showPeople && (
        <Sheet title="Pessoas que compartilham a localização com você" onClose={() => setShowPeople(false)}>
          <div className="maps-list">
            {peopleList.map((c) => (
              <SheetItem key={c.id} onClick={() => { setShowPeople(false); setPerson(c); centerOn(c); }}>
                {c.name} · {agoText(c.time)}{c.acc ? ` · ±${c.acc} m` : ''}
              </SheetItem>
            ))}
          </div>
        </Sheet>
      )}
      {person && (
        <Sheet title={`${person.name} · ${agoText(person.time)}${person.acc ? ` · ±${person.acc} m` : ''}`} onClose={() => setPerson(null)}>
          <SheetItem onClick={() => { centerOn(person); setPerson(null); }}>Centralizar</SheetItem>
          <SheetItem onClick={() => { openChat(person.id); setPerson(null); }}>Abrir conversa</SheetItem>
        </Sheet>
      )}
      {showList && (
        <Sheet title={points.length ? 'Pontos salvos' : 'Nenhum ponto salvo. Segure o dedo no mapa para salvar um.'} onClose={() => setShowList(false)}>
          <div className="maps-list">
            {sorted.map((p) => (
              <SheetItem key={p.id} onClick={() => { setShowList(false); go({ kind: 'Ponto salvo', name: p.name, lat: p.lat, lon: p.lon, zoom: 16 }); }}>
                {p.name}
              </SheetItem>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}

interface PersonLoc {
  avatar?: { g: string; id: string; type: string };
  id: number;
  name: string;
  lat: number;
  lon: number;
  acc?: number;
  time: number;
}

function agoText(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

/** Abre a conversa com a pessoa nas Mensagens. */
function openChat(id: number) {
  sessionStorage.setItem('estoa.messages.open', String(id));
  window.dispatchEvent(new CustomEvent('estoaopen', { detail: { module: 'messages' } }));
}
