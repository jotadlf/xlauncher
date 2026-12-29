import { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { errMsg, Messages, type FamilyPerson, type MsgState } from '../../native/messages';
import { buildStyle, registerLocalMap, transformRequest } from '../maps/mapSource';
import { isNative, Maps, watchLocation, type Fix } from '../maps/native';
import '../maps/maps.css';
import './family.css';

const MIN = 60_000;
/** Enquanto a tela está aberta, pede de novo a cada 2 min. */
const ASK_EVERY = 2 * MIN;
/** Sem resposta depois disso, a tela diz que não respondeu. */
const ASK_WAIT = 90_000;

type Fresh = 'ok' | 'late' | 'old';

function freshness(time: number, now: number): Fresh {
  const age = now - time;
  return age <= 30 * MIN ? 'ok' : age <= 120 * MIN ? 'late' : 'old';
}

function ago(time: number, now: number): string {
  const min = Math.max(0, Math.round((now - time) / MIN));
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`;
}

function openModule(module: string) {
  window.dispatchEvent(new CustomEvent('estoaopen', { detail: { module } }));
}

export default function FamilyScreen({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<MsgState | null>(null);
  const [people, setPeople] = useState<FamilyPerson[]>([]);
  const [now, setNow] = useState(Date.now());
  const [askedAt, setAskedAt] = useState(0);
  const [hasMap, setHasMap] = useState<boolean | null>(null);
  const [me, setMe] = useState<Fix | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lon: number; n: number } | null>(null);
  const running = state === 'running';

  const load = useCallback(async () => {
    setNow(Date.now());
    try {
      const s = await Messages.status();
      setState(s.state);
      if (s.state === 'running') setPeople((await Messages.family()).people);
    } catch (e) {
      setErr(errMsg(e));
    }
  }, []);

  useEffect(() => {
    load();
    const h = Messages.addListener('changed', load);
    const poll = setInterval(load, 5000);
    return () => {
      h.then((x) => x.remove());
      clearInterval(poll);
    };
  }, [load]);

  useEffect(() => {
    if (!isNative) return setHasMap(false);
    Maps.info().then((i) => setHasMap(i.exists)).catch(() => setHasMap(false));
  }, []);

  /** O pedido automático não reinicia o prazo de resposta mostrado na tela. */
  const ask = useCallback((auto = false) => {
    if (!auto) setAskedAt(Date.now());
    Messages.askFamily().catch((e) => setErr(errMsg(e)));
  }, []);

  useEffect(() => {
    if (!running) return;
    ask();
    const t = setInterval(() => ask(true), ASK_EVERY);
    return () => clearInterval(t);
  }, [running, ask]);

  // A minha posição, só enquanto a tela está aberta
  useEffect(() => {
    if (!running) return;
    let stop: (() => void) | undefined;
    let live = true;
    watchLocation(setMe, () => {})
      .then((s) => (live ? (stop = s) : s()))
      .catch(() => {});
    return () => {
      live = false;
      stop?.();
    };
  }, [running]);

  const toggle = async (p: FamilyPerson) => {
    setBusy(p.id);
    setErr('');
    try {
      if (p.sharing) await Messages.stopSharing({ id: p.id });
      else await Messages.startSharing({ id: p.id });
      await load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  const seen = people
    .filter((p) => p.loc || p.problem || p.stoppedAt)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const statusOf = (p: FamilyPerson): string => {
    if (p.stoppedAt && !p.loc) return `Parou de compartilhar ${ago(p.stoppedAt, now)}`;
    if (p.problem) return p.problem.text;
    const answeredNow = (p.loc?.at ?? 0) >= askedAt - MIN;
    if (!askedAt || answeredNow) return '';
    return now - askedAt < ASK_WAIT ? 'Pedindo a posição…' : 'Não respondeu agora';
  };

  return (
    <div className="panel fam">
      <div className="panel-head">
        <div className="panel-title">Família</div>
        {running && <button className="text-btn" data-nav onClick={() => { ask(); load(); }}>Atualizar</button>}
        <button className="text-btn" data-nav onClick={onClose}>Fechar</button>
      </div>

      {state === null ? (
        <div className="empty">{err || 'Abrindo…'}</div>
      ) : !running ? (
        <div className="empty">
          {state === 'starting' ? 'Ligando as Mensagens…' : 'O Família usa as Mensagens, que estão desligadas. Enquanto isso, ninguém recebe a sua posição.'}
          {state !== 'starting' && (
            <div><button className="text-btn" data-nav autoFocus onClick={() => openModule('messages')}>Ligar as Mensagens</button></div>
          )}
        </div>
      ) : (
        <>
          {hasMap !== null && <FamilyMap people={people} me={me} now={now} hasMap={hasMap} focus={focus} />}
          <div className="fam-list">
            {hasMap === false && (
              <button className="fam-note" data-nav onClick={() => openModule('maps')}>Sem mapa no celular. Toque para baixar em Mapas.</button>
            )}
            {err && <div className="warn">{err}</div>}

            {seen.length === 0 && (
              <div className="empty">Ninguém compartilha com você ainda. Cada pessoa liga no próprio celular, aqui embaixo.</div>
            )}
            {seen.map((p) => {
              const f = p.loc ? freshness(p.loc.time, now) : 'old';
              const extra = statusOf(p);
              return (
                <button key={p.id} className="row" data-nav disabled={!p.loc} onClick={() => p.loc && setFocus({ lat: p.loc.lat, lon: p.loc.lon, n: Date.now() })}>
                  <span className={'fam-dot ' + f} />
                  <span className="row-main">
                    <span className="row-title">{p.name}</span>
                    {extra && <span className="row-sub">{extra}</span>}
                    {p.loc && (
                      <span className="row-sub">
                        {[p.loc.acc ? `±${p.loc.acc} m` : '', p.loc.battery != null ? `bateria ${p.loc.battery}%` : ''].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </span>
                  {p.loc && <span className={'fam-age ' + f}>{ago(p.loc.time, now)}</span>}
                </button>
              );
            })}

            <div className="section">QUEM VÊ A MINHA</div>
            {people.length === 0 && <div className="row-sub pad">Adicione a pessoa em Mensagens primeiro.</div>}
            {people.map((p) => (
              <button key={p.id} className="row" data-nav role="switch" aria-checked={p.sharing} disabled={busy !== null} onClick={() => toggle(p)}>
                <span className="row-main"><span className="row-title">{p.name}</span></span>
                <span className={'switch' + (p.sharing ? ' on' : '')} />
              </button>
            ))}
            {people.some((p) => p.sharing) && (
              <div className="row-sub pad">Vai a cada 30 min e quando a pessoa abre o Família, mesmo com o Estoa fechado. Se o celular reiniciar, digite a senha das Mensagens para voltar a enviar.</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function FamilyMap(p: { people: FamilyPerson[]; me: Fix | null; now: number; hasMap: boolean; focus: { lat: number; lon: number; n: number } | null }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const marks = useRef(new Map<string, Marker>());
  const framed = useRef(false);

  useEffect(() => {
    if (p.hasMap) registerLocalMap();
    const m = new maplibregl.Map({
      container: box.current!,
      // Sem o arquivo do mapa, mostra os pontos num fundo liso
      style: p.hasMap ? buildStyle() : { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#14161c' } }] },
      center: [-49.6, -16.0],
      zoom: 6,
      attributionControl: { compact: true },
      transformRequest,
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    map.current = m;
    const mine = marks.current;
    return () => {
      mine.clear();
      framed.current = false;
      m.remove();
      map.current = null;
    };
  }, [p.hasMap]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const keep = new Set<string>();
    const put = (key: string, lat: number, lon: number, cls: string, letter: string, label: string) => {
      keep.add(key);
      let k = marks.current.get(key);
      if (!k) {
        const el = document.createElement('div');
        el.append(document.createElement('b'), document.createElement('span'));
        k = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(m);
        marks.current.set(key, k);
      }
      k.setLngLat([lon, lat]);
      const el = k.getElement();
      el.classList.remove('ok', 'late', 'old', 'me');
      el.classList.add('fam-pin', cls);
      el.children[0].textContent = letter;
      el.children[1].textContent = label;
    };
    for (const x of p.people)
      if (x.loc) put('p' + x.id, x.loc.lat, x.loc.lon, freshness(x.loc.time, p.now), x.name.trim().charAt(0).toUpperCase(), `${x.name} · ${ago(x.loc.time, p.now)}`);
    if (p.me) put('me', p.me.lat, p.me.lon, 'me', '', 'Eu');
    marks.current.forEach((k, key) => {
      if (keep.has(key)) return;
      k.remove();
      marks.current.delete(key);
    });
    // Enquadra todos uma vez, ao abrir
    const pts = p.people.filter((x) => x.loc).map((x) => [x.loc!.lon, x.loc!.lat] as [number, number]);
    if (!framed.current && pts.length) {
      framed.current = true;
      const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
      pts.forEach((c) => b.extend(c));
      m.fitBounds(b, { padding: 56, maxZoom: 15, duration: 0 });
    }
  }, [p.people, p.me, p.now, p.hasMap]);

  useEffect(() => {
    if (p.focus) map.current?.easeTo({ center: [p.focus.lon, p.focus.lat], zoom: Math.max(map.current.getZoom(), 15), duration: 500 });
  }, [p.focus]);

  return <div className="fam-map"><div ref={box} className="maps-map" /></div>;
}
