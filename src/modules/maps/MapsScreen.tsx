import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { takeSection } from '../../settingsLink';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { loadImage } from '../messages/images';
import { Messages, type SharedPlace } from '../../native/messages';
import './maps.css';
import { Sheet, SheetItem } from '../../components/Sheet';
import { getHere, isNative, Maps, mapsOf, setHere, watchLocation, type BulkState, type DownloadState, type Fix, type MapFile, type MapInfo, type StorageInfo } from './native';
import { buildStyle, transformRequest, registerLocalMaps } from './mapSource';
import catalogo, { urlDoMapa, type MapaCatalogo } from './catalogo';
import { loadPoints, loadView, RAIOS, reconcileShared, savePoints, saveView, syncPlaces, type SavedPoint } from './storage';
import { Launcher } from '../../native/launcher';
import { search, type Hit } from './search';
import { isDesktop } from '../../platform';
import { dist, distText, makeLine, offLimit, snap, split, type Snap } from './progress';
import { arquivosDoPacote, km, pacotesRotas, PERFIS, Routes, routesSupported, tempo, type PacoteRotas, type Perfil, type RouteDownload, type RouteFile, type RouteResult } from './routes';

const mb = (n: number) => (n >= 1e9 ? (n / 1073741824).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB');

export default function MapsScreen({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<MapInfo | null>(null);
  const [webFile, setWebFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'mapa' | 'baixar'>(() => (takeSection('maps') ? 'baixar' : 'mapa'));
  const [rfiles, setRfiles] = useState<RouteFile[]>([]);
  const [rdl, setRdl] = useState<RouteDownload | undefined>();

  const refresh = useCallback(async () => {
    if (!isNative) {
      setInfo({ exists: false, size: 0 });
      return;
    }
    try {
      const i = await Maps.info();
      setInfo(i);
      if (i.download?.status === 'erro') setError('O download falhou. Confira a internet e tente de novo.');
      if (i.bulk?.status === 'erro')
        setError(`${i.bulk.failed ?? 'Alguns'} mapa(s) não baixaram. Os outros ficaram. Toque em Baixar o que falta para tentar de novo.`);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
    if (routesSupported) {
      try {
        const r = await Routes.info();
        setRfiles(r.files);
        setRdl(r.download && (r.download.status === 'baixando' || r.download.status === 'pausado') ? r.download : undefined);
        if (r.download?.status === 'erro') setError('O download das rotas falhou. Confira a internet e tente de novo.');
      } catch (e) {
        setError(String((e as Error).message ?? e));
      }
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Enquanto baixa, atualiza o andamento.
  const downloading = !!info?.download && (info.download.status === 'baixando' || info.download.status === 'pausado');
  const bulk = info?.bulk && (info.bulk.status === 'baixando' || info.bulk.status === 'pausado') ? info.bulk : undefined;
  useEffect(() => {
    if (!downloading && !rdl && !bulk) return;
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [downloading, !!rdl, !!bulk, refresh]);

  const startDownload = async (m: MapaCatalogo) => {
    setError(null);
    try {
      await Maps.download({ url: urlDoMapa(m), id: m.id });
      await refresh();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  // Brasil completo: todos os estados que faltam, baixando juntos
  const startBulk = async (items: MapaCatalogo[]) => {
    setError(null);
    try {
      await Maps.downloadMany!({ id: 'brasil-completo', items: items.map((m) => ({ id: m.id, url: urlDoMapa(m) })) });
      await refresh();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  const chooseStorage = async (card: boolean) => {
    try {
      await Maps.setStorage!({ card });
      await refresh();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  const chooseFolder = async (reset: boolean) => {
    try {
      await Maps.pickFolder!({ reset });
      await refresh();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  const startRoutes = async (p: PacoteRotas) => {
    setError(null);
    try {
      await Routes.download({ id: p.id, files: arquivosDoPacote(p) });
      await refresh();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  const removeRoutes = async (p: PacoteRotas) => {
    await Routes.remove({ names: arquivosDoPacote(p).map((f) => f.name) });
    refresh();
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
          bulk={bulk}
          storage={info?.storage}
          onBulk={isNative ? startBulk : undefined}
          onCancelBulk={() => Maps.cancelMany!().then(refresh)}
          onStorage={chooseStorage}
          onFolder={Maps.pickFolder ? chooseFolder : undefined}
          routes={routesSupported ? { files: rfiles, download: rdl, onDownload: startRoutes, onRemove: removeRoutes, onCancel: () => Routes.cancelDownload().then(refresh) } : undefined}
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
  routes?: RoutesCatalog;
  bulk?: BulkState;
  storage?: StorageInfo;
  onBulk?: (items: MapaCatalogo[]) => void;
  onCancelBulk: () => void;
  onStorage: (card: boolean) => void;
  onFolder?: (reset: boolean) => void;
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
      {p.storage && <StoragePick s={p.storage} onPick={p.onStorage} onFolder={p.onFolder} />}
      {p.routes && <RoutePacks {...p.routes} busy={!!dl} />}
      {GRUPOS.map((g) => (
        <div key={g} className="field">
          <div className="section">{g.toUpperCase()}</div>
          {catalogo.filter((m) => m.grupo === g).map(row)}
          {g === 'Mundo' && p.onBulk && (
            <BrasilCompleto have={have} bulk={p.bulk} busy={!!dl} onDownload={p.onBulk} onCancel={p.onCancelBulk} />
          )}
        </div>
      ))}
      <div className="field">
        <div className="section">OUTROS ARQUIVOS</div>
        {extras.map((f) => row({ id: f.id, nome: f.id, grupo: '', maxzoom: 0 }))}
        <div className="card">
          <div className="row-sub">Tem um arquivo .pmtiles {isDesktop ? 'no PC' : 'no celular (de outro lugar ou feito no PC)'}? Copie para o Estoa.</div>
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

/** Celular ou cartão microSD (só aparece a escolha com cartão no celular). */
function StoragePick({ s, onPick, onFolder }: { s: StorageInfo; onPick: (card: boolean) => void; onFolder?: (reset: boolean) => void }) {
  // PC: a pasta escolhida faz o papel do cartão microSD
  if (s.folder !== undefined && onFolder)
    return (
      <div className="field">
        <div className="section">PASTA DOS MAPAS E ROTAS</div>
        <div className="row-sub">{s.folder} · {mb(s.phoneFree)} livres</div>
        <div className="maps-route-modes">
          <button className="maps-chip" data-nav onClick={() => onFolder(false)}>Escolher outra pasta</button>
          {!s.defaultFolder && <button className="maps-chip" data-nav onClick={() => onFolder(true)}>Voltar à pasta do Estoa</button>}
        </div>
        <div className="row-sub">O que já baixou continua onde está. Dá para usar um HD externo ou outro SSD.</div>
      </div>
    );
  if (!s.hasCard)
    return <div className="row-sub pad">Espaço livre no celular: {mb(s.phoneFree)}. Com um cartão microSD, dá para guardar os mapas e as rotas nele.</div>;
  return (
    <div className="field">
      <div className="section">GUARDAR NOVOS DOWNLOADS EM</div>
      <div className="maps-route-modes">
        <button className={'maps-chip' + (!s.card ? ' on' : '')} data-nav onClick={() => onPick(false)}>
          Celular · {mb(s.phoneFree)} livres
        </button>
        <button className={'maps-chip' + (s.card ? ' on' : '')} data-nav onClick={() => onPick(true)}>
          Cartão microSD · {mb(s.cardFree ?? 0)} livres
        </button>
      </div>
      <div className="row-sub">O que já baixou continua onde está. No cartão, o Estoa usa a própria pasta dele, que some se o app for desinstalado.</div>
    </div>
  );
}

/** Todos os estados com ruas, de uma vez. Juntos com o Mundo leve, viram um mapa só. */
function BrasilCompleto(p: { have: Map<string, MapFile>; bulk?: BulkState; busy: boolean; onDownload: (items: MapaCatalogo[]) => void; onCancel: () => void }) {
  const estados = catalogo.filter((m) => m.grupo === 'Estados do Brasil');
  const faltam = estados.filter((m) => !p.have.has(m.id));
  const tem = estados.length - faltam.length;
  const falta = faltam.reduce((t, m) => t + (m.size ?? 0), 0);
  const noAparelho = estados.reduce((t, m) => t + (p.have.get(m.id)?.size ?? 0), 0);
  const mine = p.bulk && p.bulk.id === 'brasil-completo';
  return (
    <div className="card maps-row">
      <div className="row-main">
        <div className="row-title">Brasil completo (com ruas)</div>
        <div className="row-sub">
          {faltam.length === 0
            ? `No aparelho · ${mb(noAparelho)} · todos os estados e o DF`
            : `${tem ? `${tem} de ${estados.length} mapas no aparelho · ` : ''}falta${faltam.length > 1 ? 'm' : ''} ${mb(falta)}`}
          {' · Todos os estados com ruas, um arquivo por estado. Com o Mundo leve, aparecem juntos.'}
        </div>
        {mine && p.bulk && (
          <div className="field">
            <div className="maps-bar">
              <div style={{ width: (p.bulk.total > 0 ? Math.floor((p.bulk.done / p.bulk.total) * 100) : 0) + '%' }} />
            </div>
            <div className="row-sub">
              {p.bulk.status === 'pausado' ? 'Pausado (esperando internet). ' : 'Baixando… '}
              {p.bulk.finished} de {p.bulk.count} mapas · {mb(p.bulk.done)}
            </div>
            <button className="text-btn danger" data-nav onClick={p.onCancel}>
              Cancelar
            </button>
          </div>
        )}
      </div>
      {!mine && faltam.length > 0 && (
        <button className="btn" data-nav disabled={p.busy || !!p.bulk} onClick={() => p.onDownload(faltam)}>
          {tem ? 'Baixar o que falta' : 'Baixar tudo'}
        </button>
      )}
    </div>
  );
}

interface RoutesCatalog {
  files: RouteFile[];
  download?: RouteDownload;
  onDownload: (p: PacoteRotas) => void;
  onRemove: (p: PacoteRotas) => void;
  onCancel: () => void;
}

function RoutePacks(p: RoutesCatalog & { busy: boolean }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const have = new Map(p.files.map((f) => [f.name, f]));
  return (
    <div className="field">
      <div className="section">ROTAS (NAVEGAÇÃO SEM INTERNET)</div>
      {pacotesRotas.map((r) => {
        const files = r.pedacos.map((n) => have.get(n + '.rd5'));
        const all = files.every(Boolean);
        const some = files.some(Boolean);
        const size = files.reduce((t, f) => t + (f?.size ?? 0), 0);
        const mine = p.download && p.download.id === r.id;
        return (
          <div className="card maps-row" key={r.id}>
            <div className="row-main">
              <div className="row-title">{r.nome}</div>
              <div className="row-sub">
                {all ? `No aparelho · ${mb(size)}` : some ? `Incompleto · ${mb(size)}` : r.size ? mb(r.size) : 'Tamanho aparece ao baixar'}
                {r.nota ? ` · ${r.nota}` : ''}
              </div>
              {mine && p.download && <Progress d={p.download as DownloadState} onCancel={p.onCancel} />}
            </div>
            {!mine &&
              (all ? (
                <button
                  className={'text-btn' + (confirm === r.id ? ' danger' : '')}
                  data-nav
                  onClick={() => (confirm === r.id ? (setConfirm(null), p.onRemove(r)) : setConfirm(r.id))}
                >
                  {confirm === r.id ? 'Apagar mesmo?' : 'Apagar'}
                </button>
              ) : (
                <button className="btn" data-nav disabled={!!p.download || p.busy} onClick={() => p.onDownload(r)}>
                  Baixar
                </button>
              ))}
          </div>
        );
      })}
      <div className="row-sub pad">{isDesktop ? 'Com o pacote, clique com o botão direito num ponto do mapa e escolha Rota até aqui.' : 'Com o pacote, segure o dedo num ponto do mapa e toque em Rota até aqui.'}</div>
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
  const [pending, setPending] = useState<{ lat: number; lon: number; where?: string } | null>(null);
  const [editing, setEditing] = useState<SavedPoint | null>(null);
  const [selected, setSelected] = useState<SavedPoint | null>(null);
  const [showList, setShowList] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  // Rota: destino, partida (GPS ou ponto no mapa), meio de transporte
  const [dest, setDest] = useState<RoutePoint | null>(null);
  const [origin, setOrigin] = useState<RoutePoint | 'gps'>('gps');
  const [perfil, setPerfil] = useState<Perfil>(() => (localStorage.getItem('estoa.maps.perfil') as Perfil) || 'car');
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [routing, setRouting] = useState(false);
  const [routeErr, setRouteErr] = useState<string | null>(null);
  const [pickOrigin, setPickOrigin] = useState(false);
  const pickOriginRef = useRef(false);
  pickOriginRef.current = pickOrigin;
  const routeMarkers = useRef<Marker[]>([]);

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
    // O dedo treme um pouco no celular de verdade: só cancela se andar mais de 12 px
    let start: { x: number; y: number } | null = null;
    map.on('touchstart', (e) => {
      clear();
      if (e.originalEvent.touches.length !== 1) return;
      const at = e.lngLat;
      start = { x: e.point.x, y: e.point.y };
      timer = setTimeout(() => pressAt(at.lat, at.lng), 600);
    });
    map.on('touchmove', (e) => {
      if (!start || e.originalEvent.touches.length !== 1 || Math.hypot(e.point.x - start.x, e.point.y - start.y) > 12) clear();
    });
    map.on('touchend', clear);
    map.on('contextmenu', (e) => pressAt(e.lngLat.lat, e.lngLat.lng));
    // Escolhendo a partida da rota: o ponto segurado vira a partida
    function pressAt(lat: number, lon: number) {
      if (pickOriginRef.current) {
        pickOriginRef.current = false;
        setPickOrigin(false);
        setOrigin({ lat, lon, name: 'Ponto no mapa' });
      } else setPending({ lat, lon });
    }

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
      el.className = 'maps-pin' + (p.alert ? ' place' : '');
      el.title = p.name;
      el.onclick = (ev) => {
        ev.stopPropagation();
        setSelected(p);
      };
      return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lon, p.lat]).addTo(map);
    });
  }, [points]);

  // Os locais marcados vão para o Chat Seguro ao abrir o Mapa (ele é quem recebe as posições)
  useEffect(() => syncPlaces(points), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Locais que os contatos compartilharam: ofertas para aceitar e atualizações dos aceitos
  const [offers, setOffers] = useState<SharedPlace[]>([]);
  const [contactsAll, setContactsAll] = useState<{ id: number; name: string }[]>([]);
  const loadShared = useCallback(() => {
    if (!Messages.sharedPlaces) return;
    Messages.sharedPlaces()
      .then((r) => {
        const rec = reconcileShared(loadPoints(), r.places);
        if (rec.changed) {
          setPoints(rec.points);
          savePoints(rec.points);
        }
        rec.gone.forEach((key) => Messages.answerPlace?.({ key, forget: true }).catch(() => {}));
        setOffers(rec.offers);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadShared();
    Messages.contacts().then((r) => setContactsAll(r.contacts.filter((c) => !c.locked).map((c) => ({ id: c.id, name: c.name })))).catch(() => {});
    const sub = Messages.addListener('changed', (ev) => ev.what === 'places' && loadShared());
    return () => void sub.then((h) => h.remove());
  }, [loadShared]);
  const acceptOffer = (o: SharedPlace) => {
    const p: SavedPoint = { id: 's' + Date.now().toString(36), name: o.name ?? 'Local', lat: o.lat!, lon: o.lon!, alert: true, r: o.r ?? 250, src: o.key, fromName: o.fromName };
    const next = [...loadPoints(), p];
    setPoints(next);
    savePoints(next);
    setOffers((l) => l.filter((x) => x.key !== o.key));
    Messages.answerPlace?.({ key: o.key, accept: true }).catch(() => {});
  };
  const declineOffer = (o: SharedPlace) => {
    setOffers((l) => l.filter((x) => x.key !== o.key));
    Messages.answerPlace?.({ key: o.key, accept: false }).catch(() => {});
  };
  /** Manda o local (ou a remoção) para os contatos; quem saiu da lista recebe "apagar". */
  const sendShares = (p: SavedPoint, before: number[] = []) => {
    if (!Messages.sendPlace) return;
    const now = p.sharedWith ?? [];
    for (const id of now) Messages.sendPlace({ contactId: id, place: { id: p.id, name: p.name, lat: p.lat, lon: p.lon, r: p.r ?? 250 } }).catch(() => {});
    for (const id of before) if (!now.includes(id)) Messages.sendPlace({ contactId: id, place: { id: p.id, del: true } }).catch(() => {});
  };

  // Pessoas que compartilham a localização pelas Mensagens (+ "Ver no mapa")
  const people = useRef<Marker[]>([]);
  const [peopleList, setPeopleList] = useState<PersonLoc[]>([]);
  const [showPeople, setShowPeople] = useState(false);
  const [person, setPerson] = useState<PersonLoc | null>(null);
  // Etiqueta de cada pessoa (nome · distância de você · há quanto tempo), atualizada quando você anda
  const peopleLabels = useRef<{ el: HTMLElement; c: PersonLoc }[]>([]);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  // Veio de "Ver no mapa": quando a sua posição chegar, enquadra você e a pessoa juntos
  const fitMe = useRef<{ lat?: number; lon?: number; all?: boolean } | null>(null);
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
    if (focus) fitMe.current = focus;
    let first = true;
    const load = () =>
      Messages.contacts()
        .then((r) => {
          if (!live) return;
          // Conversa trancada não aparece no mapa
          const list = r.contacts.filter((c) => c.loc && !c.locked).map((c) => ({ id: c.id, name: c.name, lat: c.loc!.lat, lon: c.loc!.lon, acc: c.loc!.acc, time: c.loc!.time, avatar: c.avatar }));
          setPeopleList(list);
          people.current.forEach((m) => m.remove());
          peopleLabels.current = [];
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
            label.textContent = personText(c, fixRef.current, pointsRef.current);
            el.appendChild(label);
            peopleLabels.current.push({ el: label, c });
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
      const you = document.createElement('span');
      you.className = 'maps-person-label maps-me-label';
      you.textContent = 'Você';
      el.appendChild(you);
      meRef.current = new maplibregl.Marker({ element: el }).setLngLat([fix.lon, fix.lat]).addTo(map);
    } else meRef.current.setLngLat([fix.lon, fix.lat]);
    if (follow.current) map.easeTo({ center: [fix.lon, fix.lat], zoom: Math.max(map.getZoom(), navRef.current ? 17 : 15), duration: 500 });
    peopleLabels.current.forEach(({ el, c }) => (el.textContent = personText(c, fix, points)));
    // Você e quem compartilhou, juntos na tela, para ver se está perto ou longe
    const f = fitMe.current;
    if (f && peopleList.length) {
      fitMe.current = null;
      const who = f.all ? peopleList : peopleList.filter((c) => c.lat === f.lat && c.lon === f.lon);
      if (who.length) {
        const b = new maplibregl.LngLatBounds();
        who.forEach((c) => b.extend([c.lon, c.lat]));
        b.extend([fix.lon, fix.lat]);
        follow.current = false;
        map.fitBounds(b, { padding: 90, maxZoom: 16, duration: 600 });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix]);

  // Com gente compartilhando a localização, liga o GPS (sem seguir) para mostrar você no mapa também
  useEffect(() => {
    if (peopleList.length && gps === 'off' && !isDesktop) startGps(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peopleList.length]);

  const locate = () => startGps(true);
  const startGps = async (follows: boolean) => {
    follow.current = follows;
    setGpsMsg(null);
    if (follows && fix && mapRef.current) mapRef.current.easeTo({ center: [fix.lon, fix.lat], zoom: Math.max(mapRef.current.getZoom(), 15) });
    if (gps !== 'off') return;
    setGps('waiting');
    try {
      stopGps.current = await watchLocation(
        (f) => {
          setGps('on');
          setGpsMsg(null);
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

  const savePending = (v: PlaceValues) => {
    if (!pending) return;
    const p: SavedPoint = { id: Date.now().toString(36), name: v.name || (v.alert ? 'Local' : 'Ponto salvo'), lat: pending.lat, lon: pending.lon, ...(v.alert ? { alert: true, r: v.r } : {}), ...(v.sharedWith.length ? { sharedWith: v.sharedWith, r: v.r } : {}) };
    const next = [...points, p];
    setPoints(next);
    savePoints(next);
    setPending(null);
    sendShares(p);
  };

  // Botão "Marcar local": na sua posição (GPS) ou no centro do mapa
  const markHere = () => {
    const f = fixRef.current;
    if (f) return setPending({ lat: f.lat, lon: f.lon, where: 'sua posição' });
    const c = mapRef.current?.getCenter();
    if (c) setPending({ lat: c.lat, lon: c.lng, where: 'centro do mapa' });
  };

  const updatePoint = (id: string, ch: Partial<SavedPoint>) => {
    const next = points.map((x) => {
      if (x.id !== id) return x;
      const n = { ...x, ...ch };
      if (!n.alert && !n.sharedWith?.length && !n.src) delete n.r;
      return n;
    });
    setPoints(next);
    savePoints(next);
    setSelected((s) => (s && s.id === id ? { ...s, ...ch } : s));
  };

  const removePoint = (p: SavedPoint) => {
    const next = points.filter((x) => x.id !== p.id);
    setPoints(next);
    savePoints(next);
    setSelected(null);
    // Compartilhado por mim: some também nos contatos. Recebido: deixa de acompanhar.
    if (p.sharedWith?.length) sendShares({ ...p, sharedWith: [] }, p.sharedWith);
    if (p.src) Messages.answerPlace?.({ key: p.src, forget: true }).catch(() => {});
  };

  const zoom = (d: number) => mapRef.current?.easeTo({ zoom: mapRef.current.getZoom() + d, duration: 250 });

  // ---------- rota ----------
  const hasFix = !!fix;
  const fixRef = useRef<Fix | null>(null);
  fixRef.current = fix;
  // Navegação: onde você está na rota, recálculo ao sair do caminho
  const [prog, setProg] = useState<Snap | null>(null);
  const [reroute, setReroute] = useState(0);
  const [arrived, setArrived] = useState(false);
  const [nav, setNav] = useState(false);
  const navRef = useRef(false);
  navRef.current = nav;
  const navInfo = useRef({ seg: 0, off: 0, calcAt: 0 });
  const line = useMemo(() => (route ? makeLine(route.coords) : null), [route]);
  // Navegando: tela acesa (o GPS do Mapa pausa com a tela apagada, para poupar bateria)
  useEffect(() => {
    const on = nav && !!dest && !arrived;
    Launcher.keepScreenOn?.({ on }).catch(() => {});
    return () => void Launcher.keepScreenOn?.({ on: false }).catch(() => {});
  }, [nav, dest, arrived]);
  const routeTo = (p: RoutePoint) => {
    setRouteErr(null);
    setRoute(null);
    setArrived(false);
    setNav(false);
    setDest(p);
    // No PC não tem GPS: sai do "Estou aqui" marcado; sem ele, a partida é um ponto no mapa
    if (origin === 'gps' && !fixRef.current) {
      if (isDesktop && !getHere()) setPickOrigin(true);
      else startGps(false);
    }
  };
  const closeRoute = () => {
    setDest(null);
    setRoute(null);
    setProg(null);
    setArrived(false);
    setNav(false);
    setRouteErr(null);
    setPickOrigin(false);
    setOrigin('gps');
  };
  const choosePerfil = (p: Perfil) => {
    setPerfil(p);
    localStorage.setItem('estoa.maps.perfil', p);
  };

  // Calcula quando muda destino, partida, meio ou quando o GPS acha a posição
  useEffect(() => {
    if (!dest) return;
    const from = origin === 'gps' ? (fixRef.current ? { lat: fixRef.current.lat, lon: fixRef.current.lon } : null) : origin;
    if (!from) return;
    if (!routesSupported) {
      setRouteErr('Rotas offline por enquanto só no celular.');
      return;
    }
    let live = true;
    const again = reroute > 0 && navInfo.current.calcAt > 0;
    navInfo.current = { seg: 0, off: 0, calcAt: Date.now() };
    setRouting(true);
    setRouteErr(null);
    Routes.route({ from, to: { lat: dest.lat, lon: dest.lon }, profile: perfil })
      .then((r) => {
        if (!live) return;
        setRoute(r);
        setProg(null);
        // Mostra a rota inteira (no recálculo, continua seguindo você)
        const map = mapRef.current;
        if (map && r.coords.length >= 4 && !again && !navRef.current) {
          const b = new maplibregl.LngLatBounds();
          for (let i = 0; i < r.coords.length; i += 2) b.extend([r.coords[i], r.coords[i + 1]]);
          follow.current = false;
          map.fitBounds(b, { padding: { top: 90, bottom: 200, left: 50, right: 80 }, maxZoom: 16, duration: 600 });
        }
      })
      .catch((e: { message?: string }) => live && (setRoute(null), setRouteErr(e.message ?? 'Não deu para calcular a rota.')))
      .finally(() => live && setRouting(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dest, origin, perfil, origin === 'gps' && hasFix, reroute]);

  // A cada posição: consome o trecho já andado, vê se chegou e se saiu do caminho
  useEffect(() => {
    if (!line || !fix || origin !== 'gps' || routing) return;
    const s = snap(line, fix.lat, fix.lon, navInfo.current.seg);
    if (!s) return;
    const ni = navInfo.current;
    if (s.off > offLimit(perfil, fix.accuracy)) {
      ni.off++;
      // Duas posições seguidas fora do caminho: recalcula daqui (sem internet, com os pacotes de rotas)
      if (ni.off >= 2 && Date.now() - ni.calcAt > 12000) setReroute((n) => n + 1);
      return;
    }
    ni.off = 0;
    ni.seg = s.seg;
    setProg(s);
    if (line.total - s.along < 25 || dist(fix.lat, fix.lon, dest!.lat, dest!.lon) < 25) setArrived(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix, line]);

  // Desenha a linha da rota e os marcadores de partida e chegada
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const draw = () => {
      const [done, rest] = route && line && prog ? split(line, prog) : [[], route ? pairs(route.coords) : []];
      const fc = (c: [number, number][]) => ({
        type: 'FeatureCollection' as const,
        features: c.length >= 2 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: c } }] : [],
      });
      const data = fc(rest);
      // Trecho já andado: cinza, por baixo
      const feito = map.getSource('estoa-rota-feita') as maplibregl.GeoJSONSource | undefined;
      if (feito) feito.setData(fc(done));
      else {
        map.addSource('estoa-rota-feita', { type: 'geojson', data: fc(done) });
        map.addLayer({ id: 'estoa-rota-feita', type: 'line', source: 'estoa-rota-feita', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#8a8f98', 'line-width': 5, 'line-opacity': 0.7 } });
      }
      const src = map.getSource('estoa-rota') as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(data);
      else {
        map.addSource('estoa-rota', { type: 'geojson', data });
        map.addLayer({ id: 'estoa-rota-borda', type: 'line', source: 'estoa-rota', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#0b3a66', 'line-width': 9 } });
        map.addLayer({ id: 'estoa-rota', type: 'line', source: 'estoa-rota', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#4fb3ff', 'line-width': 5 } });
      }
    };
    try {
      draw();
    } catch {
      map.once('idle', () => {
        try {
          draw();
        } catch {
          /* mapa fechado */
        }
      });
    }
    routeMarkers.current.forEach((m) => m.remove());
    routeMarkers.current = [];
    if (dest) {
      const el = document.createElement('div');
      el.className = 'maps-dest';
      routeMarkers.current.push(new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([dest.lon, dest.lat]).addTo(map));
    }
    if (dest && origin !== 'gps') {
      const el = document.createElement('div');
      el.className = 'maps-origin';
      routeMarkers.current.push(new maplibregl.Marker({ element: el }).setLngLat([origin.lon, origin.lat]).addTo(map));
    }
  }, [route, dest, origin, prog]);

  const sorted = useMemo(() => [...points].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [points]);

  return (
    <div className={'maps-wrap' + (peopleList.length ? ' people' : '')}>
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

      {offers.length > 0 && !dest && (
        <div className="maps-offer">
          <div>
            <b>{offers[0].fromName}</b> compartilhou o local <b>{offers[0].name}</b>
            {offers.length > 1 ? <span className="row-sub"> · e mais {offers.length - 1}</span> : null}
          </div>
          <div className="btns">
            <button className="btn" data-nav onClick={() => acceptOffer(offers[0])}>Aceitar</button>
            <button className="btn ghost" data-nav onClick={() => { follow.current = false; mapRef.current?.flyTo({ center: [offers[0].lon!, offers[0].lat!], zoom: 15 }); }}>Ver no mapa</button>
            <button className="btn ghost" data-nav onClick={() => declineOffer(offers[0])}>Recusar</button>
          </div>
        </div>
      )}

      <div className="maps-fabs">
        <button className="maps-fab" data-nav aria-label="Aproximar" onClick={() => zoom(1)}>+</button>
        <button className="maps-fab" data-nav aria-label="Afastar" onClick={() => zoom(-1)}>−</button>
        <button className="maps-fab" data-nav aria-label="Marcar local" title="Marcar local" onClick={markHere}>📍</button>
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

      {!dest && (gpsMsg || gps === 'waiting' || mapError) && (
        <div className="maps-toast">
          {mapError ?? gpsMsg ?? 'Procurando o GPS… a céu aberto é mais rápido.'}
          {gpsMsg && isNative && /desligada/.test(gpsMsg) && (
            <button className="text-btn" onClick={() => Maps.openLocationSettings()}>Ligar</button>
          )}
        </div>
      )}
      {!dest && fix && gps === 'on' && !gpsMsg && (
        <div className="maps-toast small">
          {fix.lat.toFixed(5)}, {fix.lon.toFixed(5)}
          {fix.accuracy ? ` · ±${Math.round(fix.accuracy)} m` : ''}
        </div>
      )}

      {dest && (
        <div className="maps-route">
          <div className="maps-route-modes">
            {PERFIS.map((p) => (
              <button key={p.id} className={'maps-chip' + (perfil === p.id ? ' on' : '')} data-nav onClick={() => choosePerfil(p.id)}>
                {p.nome}
              </button>
            ))}
          </div>
          {pickOrigin ? (
            <div className="row-sub">{isDesktop ? 'Clique com o botão direito no mapa onde a rota começa.' : 'Segure o dedo no mapa onde a rota começa.'}</div>
          ) : arrived ? (
            <div className="maps-route-sum"><b>Você chegou</b></div>
          ) : routing ? (
            <div className="row-sub">{reroute > 0 && route === null && prog === null && nav ? 'Recalculando a rota…' : 'Calculando a rota…'}</div>
          ) : routeErr ? (
            <div className="row-sub warn-text">{routeErr}</div>
          ) : route ? (
            <div className="maps-route-sum">
              {prog && line && line.total > 0 ? (
                <>
                  <b>{tempo(Math.round((route.seconds * Math.max(0, line.total - prog.along)) / line.total))}</b> · faltam {km(Math.max(0, line.total - prog.along))}
                </>
              ) : (
                <>
                  <b>{tempo(route.seconds)}</b> · {km(route.meters)}
                  {route.ascend > 20 ? <span className="row-sub"> · sobe {route.ascend} m</span> : null}
                </>
              )}
            </div>
          ) : origin === 'gps' && !hasFix ? (
            <div className="row-sub">{gpsMsg ?? 'Procurando o GPS para saber de onde sair…'}</div>
          ) : null}
          <div className="row-sub">
            De: {origin === 'gps' ? (isDesktop && !getHere() ? 'escolha no mapa' : 'Minha posição') : origin.name} · Para: {dest.name}
          </div>
          <div className="btns">
            {isDesktop && !getHere() ? (
              <button className="text-btn" data-nav onClick={() => setPickOrigin(true)}>Mudar a partida</button>
            ) : origin === 'gps' ? (
              <button className="text-btn" data-nav onClick={() => setPickOrigin(true)}>Sair de outro ponto</button>
            ) : (
              <button className="text-btn" data-nav onClick={() => { setOrigin('gps'); if (!fixRef.current) startGps(false); }}>Sair da minha posição</button>
            )}
            {route && origin === 'gps' && hasFix && !arrived && (
              <button
                className="text-btn"
                data-nav
                onClick={() => {
                  const n = !nav;
                  setNav(n);
                  follow.current = n;
                  if (n && fixRef.current) mapRef.current?.easeTo({ center: [fixRef.current.lon, fixRef.current.lat], zoom: 17, duration: 500 });
                }}
              >
                {nav ? 'Ver a rota toda' : 'Navegar'}
              </button>
            )}
            <button className="text-btn" data-nav onClick={closeRoute}>Fechar rota</button>
          </div>
        </div>
      )}

      {pending && (
        <PlaceEditor
          title={pending.where ? `Marcar local · ${pending.where}` : 'Marcar local'}
          sub={`${pending.lat.toFixed(5)}, ${pending.lon.toFixed(5)}`}
          initial={{ name: '', alert: !isDesktop, r: 250, sharedWith: [] }}
          contacts={contactsAll}
          onSave={(v) => savePending(v)}
          onClose={() => setPending(null)}
        >
          <button className="btn ghost" data-nav onClick={() => { routeTo({ lat: pending.lat, lon: pending.lon, name: 'Ponto no mapa' }); setPending(null); }}>Rota até aqui</button>
          {isDesktop && (
            <button className="btn ghost" data-nav onClick={() => { setHere(pending); startGps(false); setPending(null); }}>Estou aqui (minha posição neste PC)</button>
          )}
        </PlaceEditor>
      )}

      {editing && (
        <PlaceEditor
          title="Editar local"
          sub={`${editing.lat.toFixed(5)}, ${editing.lon.toFixed(5)}`}
          initial={{ name: editing.name, alert: !!editing.alert, r: editing.r ?? 250, sharedWith: editing.sharedWith ?? [] }}
          contacts={editing.src ? undefined : contactsAll}
          from={editing.fromName}
          onSave={(v) => {
            const ch: Partial<SavedPoint> = { name: v.name || editing.name, alert: v.alert, r: v.r, sharedWith: v.sharedWith.length ? v.sharedWith : undefined };
            updatePoint(editing.id, ch);
            if (!editing.src) sendShares({ ...editing, ...ch }, editing.sharedWith ?? []);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        >
          <button className="btn ghost danger" data-nav onClick={() => { removePoint(editing); setEditing(null); }}>Apagar local</button>
        </PlaceEditor>
      )}

      {selected && (
        <Sheet title={`${selected.name}${selected.alert ? ` · avisa em ${selected.r ?? 250} m` : ''}${selected.fromName ? ` · marcado por ${selected.fromName}` : ''}${selected.sharedWith?.length ? ` · compartilhado com ${selected.sharedWith.length}` : ''}`} onClose={() => setSelected(null)}>
          <SheetItem onClick={() => { go({ kind: 'Ponto salvo', name: selected.name, lat: selected.lat, lon: selected.lon, zoom: 16 }); setSelected(null); }}>Centralizar</SheetItem>
          <SheetItem onClick={() => { routeTo({ lat: selected.lat, lon: selected.lon, name: selected.name }); setSelected(null); }}>Rota até aqui</SheetItem>
          <SheetItem onClick={() => { setEditing(selected); setSelected(null); }}>{selected.src ? 'Renomear e mudar o aviso' : 'Renomear, aviso e compartilhar'}</SheetItem>
          <SheetItem onClick={() => removePoint(selected)}>Apagar</SheetItem>
        </Sheet>
      )}

      {showPeople && (
        <Sheet title="Pessoas que compartilham a localização com você" onClose={() => setShowPeople(false)}>
          <div className="maps-list">
            {peopleList.map((c) => (
              <SheetItem key={c.id} onClick={() => { setShowPeople(false); setPerson(c); centerOn(c); }}>
                {personText(c, fix, points)}{c.acc ? ` · ±${c.acc} m` : ''}
              </SheetItem>
            ))}
          </div>
        </Sheet>
      )}
      {person && (
        <Sheet title={`${personText(person, fix, points)}${person.acc ? ` · ±${person.acc} m` : ''}`} onClose={() => setPerson(null)}>
          <SheetItem onClick={() => { centerOn(person); setPerson(null); }}>Centralizar</SheetItem>
          <SheetItem onClick={() => { routeTo({ lat: person.lat, lon: person.lon, name: person.name }); setPerson(null); }}>Rota até aqui</SheetItem>
          <SheetItem onClick={() => { openChat(person.id); setPerson(null); }}>Abrir conversa</SheetItem>
        </Sheet>
      )}
      {showList && (
        <Sheet title={points.length ? 'Pontos salvos' : (isDesktop ? 'Nenhum ponto salvo. Clique com o botão direito no mapa para salvar um.' : 'Nenhum ponto salvo. Segure o dedo no mapa para salvar um.')} onClose={() => setShowList(false)}>
          <div className="maps-list">
            {sorted.map((p) => (
              <SheetItem key={p.id} onClick={() => { setShowList(false); go({ kind: 'Ponto salvo', name: p.name, lat: p.lat, lon: p.lon, zoom: 16 }); }}>
                {p.name}{p.alert ? ` · avisa em ${p.r ?? 250} m` : ''}
              </SheetItem>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}

interface PlaceValues {
  name: string;
  alert: boolean;
  r: number;
  /** Contatos com quem o local é compartilhado (pelo Chat Seguro). */
  sharedWith: number[];
}

/** Marcar ou editar um local: nome em primeiro lugar, aviso de chegada e tamanho. */
function PlaceEditor(p: { title: string; sub: string; initial: PlaceValues; contacts?: { id: number; name: string }[]; from?: string; onSave: (v: PlaceValues) => void; onClose: () => void; children?: ReactNode }) {
  const [name, setName] = useState(p.initial.name);
  const [alert, setAlert] = useState(p.initial.alert);
  const [r, setR] = useState(p.initial.r);
  const [share, setShare] = useState<number[]>(p.initial.sharedWith);
  const save = () => p.onSave({ name: name.trim().slice(0, 40), alert, r, sharedWith: share });
  const toggle = (id: number) => setShare((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  return (
    <Sheet title={p.title} onClose={p.onClose}>
      <div className="pad-sheet field">
        <div className="row-sub">{p.sub}</div>
        <label className="maps-label" htmlFor="maps-place-name">Nome do local</label>
        <input id="maps-place-name" className="input" data-nav autoFocus placeholder="Ex.: Casa, Trabalho, Casa da mãe" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        {!isDesktop && (
          <>
            <div className="maps-route-modes">
              <button className={'maps-chip' + (alert ? ' on' : '')} data-nav onClick={() => setAlert(!alert)}>
                {alert ? 'Avisar quando um contato chegar ou sair: sim' : 'Avisar quando um contato chegar ou sair: não'}
              </button>
            </div>
            {(alert || share.length > 0) && (
              <div className="maps-route-modes">
                {RAIOS.map((x) => (
                  <button key={x} className={'maps-chip' + (r === x ? ' on' : '')} data-nav onClick={() => setR(x)}>{x} m</button>
                ))}
              </div>
            )}
            {p.from && <div className="row-sub">Marcado por {p.from}. Se {p.from} renomear, mudar ou apagar, muda aqui também. O aviso é só seu.</div>}
            {p.contacts && p.contacts.length > 0 && (
              <>
                <div className="maps-label">Compartilhar com (pelo Chat Seguro)</div>
                <div className="maps-route-modes">
                  {p.contacts.map((c) => (
                    <button key={c.id} className={'maps-chip' + (share.includes(c.id) ? ' on' : '')} data-nav onClick={() => toggle(c.id)}>{c.name}</button>
                  ))}
                </div>
                {share.length > 0 && <div className="row-sub">Quem receber aceita antes de entrar no mapa dele. Renomear, mudar ou apagar aqui muda lá também.</div>}
              </>
            )}
          </>
        )}
        <div className="btns">
          <button className="btn" data-nav onClick={save}>Salvar</button>
          <button className="btn ghost" data-nav onClick={p.onClose}>Cancelar</button>
        </div>
        {p.children}
      </div>
    </Sheet>
  );
}

interface RoutePoint {
  lat: number;
  lon: number;
  name: string;
}

/** [lon, lat, lon, lat...] → [[lon, lat], ...] */
function pairs(c: number[]) {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < c.length; i += 2) out.push([c[i], c[i + 1]]);
  return out;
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

/** "Ana · 2,4 km de você · há 3 min" (sem a distância enquanto o GPS não acha você). */
function personText(c: PersonLoc, me: { lat: number; lon: number } | null, pts: SavedPoint[] = []) {
  const at = pts.filter((p) => p.alert).find((p) => dist(p.lat, p.lon, c.lat, c.lon) <= (p.r ?? 250));
  const d = me ? ` · ${distText(dist(me.lat, me.lon, c.lat, c.lon))} de você` : '';
  return `${c.name}${at ? ` · em ${at.name}` : ''}${d} · ${agoText(c.time)}`;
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
