import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Messages } from '../../native/messages';
import './maps.css';
import { Sheet, SheetItem } from '../../components/Sheet';
import { DEFAULT_MAP_URL, isNative, Maps, watchLocation, type Fix, type MapInfo } from './native';
import { buildStyle, transformRequest, registerLocalMap } from './mapSource';
import { loadPoints, loadView, savePoints, saveView, type SavedPoint } from './storage';
import { search, type Hit } from './search';

const GOIAS: [number, number, number, number] = [-55.5, -21.5, -43.5, -10.5];
const mb = (n: number) => (n / 1048576).toFixed(n > 1048576 * 100 ? 0 : 1) + ' MB';

export default function MapsScreen({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<MapInfo | null>(null);
  const [webFile, setWebFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);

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
  const downloading = info?.download && (info.download.status === 'baixando' || info.download.status === 'pausado');
  useEffect(() => {
    if (!downloading) return;
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [downloading, refresh]);

  const startDownload = async () => {
    setError(null);
    setMenu(false);
    try {
      await Maps.download({ url: DEFAULT_MAP_URL });
      await refresh();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  const pick = async () => {
    setError(null);
    setMenu(false);
    if (!isNative) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.pmtiles';
      input.onchange = () => input.files?.[0] && setWebFile(input.files[0]);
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

  const [confirmRemove, setConfirmRemove] = useState(false);
  const remove = async () => {
    if (!confirmRemove) return setConfirmRemove(true);
    setConfirmRemove(false);
    setMenu(false);
    await Maps.remove();
    refresh();
  };

  const ready = !!webFile || !!info?.exists;

  return (
    <div className="panel maps-panel">
      <div className="panel-head">
        <div className="panel-title">Mapas</div>
        {ready && isNative && (
          <button className="text-btn" data-nav onClick={() => setMenu(true)}>
            Opções
          </button>
        )}
        <button className="text-btn" data-nav autoFocus={!ready} onClick={onClose}>
          Fechar
        </button>
      </div>

      {ready ? (
        <MapView key={webFile ? webFile.name : String(info?.updated ?? 0)} file={webFile ?? undefined} />
      ) : (
        <div className="maps-setup">
          <div className="card">
            <div className="row-title">Mapa de Goiás offline</div>
            <div className="row-sub">
              Baixe uma vez com internet (Wi-Fi é melhor, o arquivo é grande). Depois o mapa e o GPS funcionam sem internet.
            </div>
            {info?.download && downloading ? (
              <Progress d={info.download} onCancel={() => Maps.cancelDownload().then(refresh)} />
            ) : busy ? (
              <div className="row-sub">{busy}</div>
            ) : (
              <div className="btns">
                {isNative && (
                  <button className="btn" data-nav onClick={startDownload}>
                    Baixar mapa de Goiás
                  </button>
                )}
                <button className="btn ghost" data-nav onClick={pick}>
                  Escolher arquivo .pmtiles
                </button>
              </div>
            )}
            {error && <div className="warn">{error}</div>}
          </div>
          <div className="row-sub pad">Dados: © OpenStreetMap (ODbL), no formato da Protomaps.</div>
        </div>
      )}

      {menu && info && (
        <Sheet title={`Mapa no aparelho · ${mb(info.size)}`} onClose={() => { setMenu(false); setConfirmRemove(false); }}>
          {downloading && info.download ? (
            <div className="pad-sheet">
              <Progress d={info.download} onCancel={() => Maps.cancelDownload().then(refresh)} />
            </div>
          ) : (
            <SheetItem onClick={startDownload}>Baixar versão nova do mapa</SheetItem>
          )}
          <SheetItem onClick={pick}>Trocar por outro arquivo .pmtiles</SheetItem>
          <SheetItem onClick={remove}>{confirmRemove ? 'Toque de novo para apagar o mapa' : 'Apagar o mapa'}</SheetItem>
          {busy && <div className="sheet-foot">{busy}</div>}
          {error && <div className="sheet-foot">{error}</div>}
          <div className="sheet-foot">Dados: © OpenStreetMap (ODbL) · Protomaps</div>
        </Sheet>
      )}
    </div>
  );
}

function Progress({ d, onCancel }: { d: NonNullable<MapInfo['download']>; onCancel: () => void }) {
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

function MapView({ file }: { file?: File }) {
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
    registerLocalMap(file);
    const v = loadView();
    const map = new maplibregl.Map({
      container: box.current!,
      style: buildStyle(),
      center: v ? [v.lon, v.lat] : [-49.6, -16.0],
      zoom: v?.zoom ?? 6,
      minZoom: 4,
      maxBounds: GOIAS,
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
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let live = true;
    const focusRaw = sessionStorage.getItem('estoa.maps.focus');
    sessionStorage.removeItem('estoa.maps.focus');
    const focus = focusRaw ? (JSON.parse(focusRaw) as { lat: number; lon: number }) : null;
    if (focus) {
      follow.current = false;
      map.jumpTo({ center: [focus.lon, focus.lat], zoom: 15 });
    }
    Messages.contacts()
      .then((r) => {
        if (!live) return;
        people.current.forEach((m) => m.remove());
        people.current = r.contacts
          .filter((c) => c.loc)
          .map((c) => {
            const el = document.createElement('div');
            el.className = 'maps-person';
            const min = Math.round((Date.now() - c.loc!.time) / 60000);
            el.textContent = c.name.trim().charAt(0).toUpperCase();
            el.title = `${c.name} · há ${min} min`;
            const label = document.createElement('span');
            label.className = 'maps-person-label';
            label.textContent = `${c.name} · ${min < 60 ? `há ${min} min` : `há ${Math.round(min / 60)} h`}`;
            el.appendChild(label);
            return new maplibregl.Marker({ element: el }).setLngLat([c.loc!.lon, c.loc!.lat]).addTo(map);
          });
      })
      .catch(() => {});
    return () => {
      live = false;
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
