import * as maplibregl from 'maplibre-gl';
import { FileSource, PMTiles, type RangeResponse, type Source } from 'pmtiles';
import { layers, namedFlavor } from '@protomaps/basemaps';
import type { StyleSpecification } from 'maplibre-gl';
import { Maps } from './native';
// O worker do MapLibre vai junto no build (sem isso ele tenta carregar um arquivo que não existe).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

maplibregl.setWorkerUrl(workerUrl);

export const MAP_KEY = 'estoa-mapa';

/** Lê um PMTiles guardado no aparelho, em pedaços, pelo plugin nativo. */
class NativeSource implements Source {
  constructor(private id: string) {}
  getKey() {
    return 'estoa:' + this.id;
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const { data } = await Maps.read({ id: this.id, offset, length });
    const buf = await (await fetch('data:application/octet-stream;base64,' + data)).arrayBuffer();
    return { data: buf };
  }
}

/**
 * Vários mapas (mundo leve, estados, países) viram um mapa só: para cada
 * quadradinho, usa o arquivo mais detalhado que o tenha.
 */
let archives: { id: string; p: PMTiles; maxZoom: number; area: number; b: [number, number, number, number] }[] = [];
let ready: Promise<void> = Promise.resolve();
let registered = false;

export function registerLocalMaps(ids: string[], file?: File) {
  const list = file ? [{ id: 'arquivo', p: new PMTiles(new FileSource(file)) }] : ids.map((id) => ({ id, p: new PMTiles(new NativeSource(id)) }));
  ready = Promise.all(
    list.map(async (a) => {
      try {
        const h = await a.p.getHeader();
        return { ...a, maxZoom: h.maxZoom, area: (h.maxLon - h.minLon) * (h.maxLat - h.minLat), b: [h.minLon, h.minLat, h.maxLon, h.maxLat] as [number, number, number, number] };
      } catch (e) {
        console.error('Mapa ' + a.id + ' não abriu', e);
        return null;
      }
    }),
  ).then((l) => {
    // mais detalhe primeiro; empate: o menor (mais específico)
    archives = l.filter((a): a is NonNullable<typeof a> => !!a).sort((a, b) => b.maxZoom - a.maxZoom || a.area - b.area);
  });
  if (!registered) {
    registered = true;
    maplibregl.addProtocol('pmtiles', async (params) => {
      await ready;
      if (params.type === 'json') {
        if (!archives.length) throw new Error('Nenhum mapa PMTiles válido no aparelho');
        const hs = await Promise.all(archives.map((a) => a.p.getHeader()));
        return {
          data: {
            tiles: [params.url + '/{z}/{x}/{y}'],
            minzoom: Math.min(...hs.map((h) => h.minZoom)),
            maxzoom: Math.max(...hs.map((h) => h.maxZoom)),
            bounds: [Math.min(...hs.map((h) => h.minLon)), Math.min(...hs.map((h) => h.minLat)), Math.max(...hs.map((h) => h.maxLon)), Math.max(...hs.map((h) => h.maxLat))],
          },
        };
      }
      const m = params.url.match(/\/(\d+)\/(\d+)\/(\d+)$/);
      if (!m) throw new Error('Endereço de mapa inválido');
      const [z, x, y] = [+m[1], +m[2], +m[3]];
      const tb = tileBounds(z, x, y);
      for (const a of archives) {
        if (z > a.maxZoom) continue;
        // Com muitos mapas (Brasil completo = um por estado), pula os que não cobrem o quadradinho
        if (tb[2] < a.b[0] || tb[0] > a.b[2] || tb[3] < a.b[1] || tb[1] > a.b[3]) continue;
        const t = await a.p.getZxy(z, x, y);
        if (t) return { data: new Uint8Array(t.data) };
      }
      return { data: new Uint8Array() };
    });
  }
}

/** oeste, sul, leste, norte de um quadradinho z/x/y (Web Mercator). */
function tileBounds(z: number, x: number, y: number): [number, number, number, number] {
  const n = 2 ** z;
  const lon = (i: number) => (i / n) * 360 - 180;
  const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
  return [lon(x), lat(y + 1), lon(x + 1), lat(y)];
}

const assets = () => new URL('map-assets/', location.href).href;

/** Estilo escuro da Protomaps, em português, com fontes e ícones dentro do app. */
export function buildStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: assets() + 'fonts/{fontstack}/{range}.pbf',
    sprite: assets() + 'sprites/dark',
    sources: {
      protomaps: {
        type: 'vector',
        url: 'pmtiles://' + MAP_KEY,
        attribution: '© OpenStreetMap (ODbL) · Protomaps',
      },
    },
    layers: layers('protomaps', namedFlavor('dark'), { lang: 'pt' }),
  };
}

/** As pastas das fontes não têm espaço ("Noto-Sans-Regular"). Fonte desconhecida vira a Regular. */
export function transformRequest(url: string, kind?: string) {
  if (kind !== 'Glyphs') return { url };
  const m = url.match(/fonts\/([^/]+)\/(\d+-\d+\.pbf)$/);
  if (!m) return { url };
  const first = decodeURIComponent(m[1]).split(',')[0].trim();
  const known = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic'];
  const font = (known.includes(first) ? first : 'Noto Sans Regular').replace(/ /g, '-');
  return { url: url.slice(0, m.index) + 'fonts/' + font + '/' + m[2] };
}
