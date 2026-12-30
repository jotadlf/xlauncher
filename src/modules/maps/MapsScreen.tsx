import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { takeSection } from '../../settingsLink';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { loadImage } from '../messages/images';
import { Messages } from '../../native/messages';
import './maps.css';
import { Sheet, SheetItem } from '../../components/Sheet';
import { getHere, isNative, Maps, mapsOf, setHere, watchLocation, type BulkState, type DownloadState, type Fix, type MapFile, type MapInfo, type StorageInfo } from './native';
import { buildStyle, transformRequest, registerLocalMaps } from './mapSource';
import catalogo, { urlDoMapa, type MapaCatalogo } from './catalogo';
import { loadPoints, loadView, savePoints, saveView, type SavedPoint } from './storage';
import { search, type Hit } from './search';
import { isDesktop } from '../../platform';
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
  const [pending, setPending] = useState<{ lat: number; lon: number } | null>(null);
  const [selected, setSelected] = useState<SavedPoint | null>(null);
  const [name, setName] = useState('');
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
    map.on('touchstart', (e) => {
      clear();
      if (e.originalEvent.touches.length !== 1) return;
      const at = e.lngLat;
      timer = setTimeout(() => pressAt(at.lat, at.lng), 600);
    });
    map.on('touchmove', clear);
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

  // ---------- rota ----------
  const hasFix = !!fix;
  const fixRef = useRef<Fix | null>(null);
  fixRef.current = fix;
  const routeTo = (p: RoutePoint) => {
    setRouteErr(null);
    setRoute(null);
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
    setRouting(true);
    setRouteErr(null);
    Routes.route({ from, to: { lat: dest.lat, lon: dest.lon }, profile: perfil })
      .then((r) => {
        if (!live) return;
        setRoute(r);
        // Mostra a rota inteira
        const map = mapRef.current;
        if (map && r.coords.length >= 4) {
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
  }, [dest, origin, perfil, origin === 'gps' && hasFix]);

  // Desenha a linha da rota e os marcadores de partida e chegada
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const draw = () => {
      const data = {
        type: 'FeatureCollection' as const,
        features: route
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: { type: 'LineString' as const, coordinates: pairs(route.coords) },
              },
            ]
          : [],
      };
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
  }, [route, dest, origin]);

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
          ) : routing ? (
            <div className="row-sub">Calculando a rota…</div>
          ) : routeErr ? (
            <div className="row-sub warn-text">{routeErr}</div>
          ) : route ? (
            <div className="maps-route-sum">
              <b>{tempo(route.seconds)}</b> · {km(route.meters)}
              {route.ascend > 20 ? <span className="row-sub"> · sobe {route.ascend} m</span> : null}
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
            <button className="text-btn" data-nav onClick={closeRoute}>Fechar rota</button>
          </div>
        </div>
      )}

      {pending && (
        <Sheet title={`Ponto · ${pending.lat.toFixed(5)}, ${pending.lon.toFixed(5)}`} onClose={() => setPending(null)}>
          <div className="pad-sheet field">
            <button className="btn" data-nav autoFocus onClick={() => { routeTo({ lat: pending.lat, lon: pending.lon, name: name.trim() || 'Ponto no mapa' }); setPending(null); setName(''); }}>Rota até aqui</button>
            {isDesktop && (
              <button className="btn ghost" data-nav onClick={() => { setHere(pending); startGps(false); setPending(null); setName(''); }}>Estou aqui (minha posição neste PC)</button>
            )}
            <input className="input" data-nav placeholder="Nome para salvar (ex.: casa, água, ponto de encontro)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && savePending()} />
            <div className="btns">
              <button className="btn ghost" data-nav onClick={savePending}>Salvar ponto</button>
              <button className="btn ghost" data-nav onClick={() => setPending(null)}>Cancelar</button>
            </div>
          </div>
        </Sheet>
      )}

      {selected && (
        <Sheet title={`${selected.name} · ${selected.lat.toFixed(5)}, ${selected.lon.toFixed(5)}`} onClose={() => setSelected(null)}>
          <SheetItem onClick={() => { go({ kind: 'Ponto salvo', name: selected.name, lat: selected.lat, lon: selected.lon, zoom: 16 }); setSelected(null); }}>Centralizar</SheetItem>
          <SheetItem onClick={() => { routeTo({ lat: selected.lat, lon: selected.lon, name: selected.name }); setSelected(null); }}>Rota até aqui</SheetItem>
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
          <SheetItem onClick={() => { routeTo({ lat: person.lat, lon: person.lon, name: person.name }); setPerson(null); }}>Rota até aqui</SheetItem>
          <SheetItem onClick={() => { openChat(person.id); setPerson(null); }}>Abrir conversa</SheetItem>
        </Sheet>
      )}
      {showList && (
        <Sheet title={points.length ? 'Pontos salvos' : (isDesktop ? 'Nenhum ponto salvo. Clique com o botão direito no mapa para salvar um.' : 'Nenhum ponto salvo. Segure o dedo no mapa para salvar um.')} onClose={() => setShowList(false)}>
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
