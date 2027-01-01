import { Messages, type SharedPlace } from '../../native/messages';
export interface SavedPoint {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Local marcado (Casa, Trabalho...): avisa quando um contato que compartilha a localização entra ou sai. */
  alert?: boolean;
  /** Raio do local em metros. */
  r?: number;
  /** Veio de um contato ("contato:id"): quem marcou pode renomear, mudar ou apagar. */
  src?: string;
  fromName?: string;
  /** Contatos com quem compartilhei este local. */
  sharedWith?: number[];
}

export const RAIOS = [100, 250, 500];

const PK = 'estoa.maps.points';
const VK = 'estoa.maps.view';

export function loadPoints(): SavedPoint[] {
  try {
    const v = JSON.parse(localStorage.getItem(PK) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function savePoints(p: SavedPoint[]) {
  localStorage.setItem(PK, JSON.stringify(p));
  syncPlaces(p);
}

/** Passa os locais marcados para o Chat Seguro, que recebe as posições e avisa (mesmo com o Estoa fechado). */
export function syncPlaces(p: SavedPoint[] = loadPoints()) {
  const places = p.filter((x) => x.alert).map((x) => ({ id: x.id, name: x.name, lat: x.lat, lon: x.lon, r: x.r ?? 250 }));
  Messages.setPlaces?.({ places }).catch(() => {});
}

export function loadView(): { lat: number; lon: number; zoom: number } | null {
  try {
    return JSON.parse(localStorage.getItem(VK) ?? 'null');
  } catch {
    return null;
  }
}

export function saveView(v: { lat: number; lon: number; zoom: number }) {
  localStorage.setItem(VK, JSON.stringify(v));
}

/**
 * Junta os locais que os contatos compartilharam: atualiza os aceitos (nome,
 * lugar e tamanho vêm de quem marcou; o aviso é de cada um) e tira os apagados.
 * Devolve os pontos novos e as ofertas ainda sem resposta.
 */
export function reconcileShared(points: SavedPoint[], shared: SharedPlace[]): { points: SavedPoint[]; offers: SharedPlace[]; gone: string[]; changed: boolean } {
  let changed = false;
  const gone: string[] = [];
  const byKey = new Map(shared.map((x) => [x.key, x]));
  const out: SavedPoint[] = [];
  for (const p of points) {
    const s = p.src ? byKey.get(p.src) : undefined;
    if (!p.src || !s) {
      out.push(p);
      continue;
    }
    if (s.del) {
      gone.push(s.key);
      changed = true;
      continue;
    }
    const n = { ...p, name: s.name ?? p.name, lat: s.lat ?? p.lat, lon: s.lon ?? p.lon, r: p.alert ? s.r ?? p.r : p.r, fromName: s.fromName };
    if (n.name !== p.name || n.lat !== p.lat || n.lon !== p.lon || n.r !== p.r) changed = true;
    out.push(n);
  }
  const have = new Set(out.map((p) => p.src).filter(Boolean));
  // Aceito que não está no mapa (apagado aqui): deixa de acompanhar
  for (const s of shared) if (s.state === 'accepted' && !have.has(s.key) && !s.del && !points.some((p) => p.src === s.key)) gone.push(s.key);
  for (const s of shared) if (s.state === 'accepted' && s.del && !points.some((p) => p.src === s.key)) gone.push(s.key);
  const offers = shared.filter((s) => s.state === 'offer' && !s.del);
  return { points: out, offers, gone: [...new Set(gone)], changed };
}
