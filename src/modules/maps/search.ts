import type { Map as MLMap } from 'maplibre-gl';
import cidades from './cidades';
import type { SavedPoint } from './storage';

export interface Hit {
  kind: string;
  name: string;
  lat: number;
  lon: number;
  zoom: number;
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
const CIDADES = cidades.map(([name, lat, lon]) => ({ name, lat, lon, key: norm(name) }));

/** Busca sem internet: pontos salvos, os 246 municípios de Goiás + Brasília e os lugares já carregados no mapa. */
export function search(q: string, points: SavedPoint[], map: MLMap | null): Hit[] {
  const k = norm(q);
  const hits: Hit[] = [];
  const seen = new Set<string>();
  const add = (h: Hit) => {
    const id = norm(h.name) + Math.round(h.lat * 100) + Math.round(h.lon * 100);
    if (seen.has(id)) return;
    seen.add(id);
    hits.push(h);
  };
  for (const p of points) if (norm(p.name).includes(k)) add({ kind: 'Ponto salvo', name: p.name, lat: p.lat, lon: p.lon, zoom: 16 });
  const starts = CIDADES.filter((c) => c.key.startsWith(k));
  const has = CIDADES.filter((c) => !c.key.startsWith(k) && c.key.includes(k));
  for (const c of [...starts, ...has]) add({ kind: 'Cidade', name: c.name, lat: c.lat, lon: c.lon, zoom: 12 });
  if (map && map.getSource('protomaps')) {
    try {
      for (const f of map.querySourceFeatures('protomaps', { sourceLayer: 'places' })) {
        const name = String(f.properties?.['name:pt'] ?? f.properties?.name ?? '');
        if (!name || !norm(name).includes(k) || f.geometry.type !== 'Point') continue;
        const [lon, lat] = f.geometry.coordinates;
        const kindMap: Record<string, string> = { neighbourhood: 'Bairro', suburb: 'Bairro', locality: 'Localidade', village: 'Povoado', hamlet: 'Povoado', town: 'Cidade', city: 'Cidade' };
        add({ kind: kindMap[String(f.properties?.kind_detail ?? f.properties?.kind)] ?? 'Lugar', name, lat, lon, zoom: 14 });
        if (hits.length > 30) break;
      }
    } catch {
      /* mapa ainda carregando */
    }
  }
  return hits.slice(0, 8);
}
