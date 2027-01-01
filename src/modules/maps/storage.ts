import { Messages } from '../../native/messages';
export interface SavedPoint {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Local marcado (Casa, Trabalho...): avisa quando um contato que compartilha a localização entra ou sai. */
  alert?: boolean;
  /** Raio do local em metros. */
  r?: number;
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
