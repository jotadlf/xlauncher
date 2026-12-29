export interface SavedPoint {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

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
