import * as maplibregl from 'maplibre-gl';
import { FileSource, PMTiles, Protocol, type RangeResponse, type Source } from 'pmtiles';
import { layers, namedFlavor } from '@protomaps/basemaps';
import type { StyleSpecification } from 'maplibre-gl';
import { Maps } from './native';
// O worker do MapLibre vai junto no build (sem isso ele tenta carregar um arquivo que não existe).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

maplibregl.setWorkerUrl(workerUrl);

export const MAP_KEY = 'estoa-mapa';

/** Lê o PMTiles guardado no celular, em pedaços, pelo plugin nativo. */
class NativeSource implements Source {
  getKey() {
    return MAP_KEY;
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const { data } = await Maps.read({ offset, length });
    const buf = await (await fetch('data:application/octet-stream;base64,' + data)).arrayBuffer();
    return { data: buf };
  }
}

/** Arquivo escolhido no navegador/PC (input de arquivo). */
class NamedFileSource extends FileSource {
  getKey() {
    return MAP_KEY;
  }
}

let protocol: Protocol | null = null;

/** Registra o protocolo pmtiles:// no MapLibre apontando para o mapa local. */
export function registerLocalMap(file?: File): PMTiles {
  if (!protocol) {
    protocol = new Protocol();
    maplibregl.addProtocol('pmtiles', protocol.tile);
  }
  protocol.tiles.delete(MAP_KEY);
  const p = new PMTiles(file ? new NamedFileSource(file) : new NativeSource());
  protocol.add(p);
  return p;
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
