/**
 * Navegação (pedido dele em 31/12): onde a pessoa está na rota, quanto já andou,
 * quanto falta e se saiu do caminho. Tudo local, sem internet.
 * coords = [lon, lat, lon, lat...] como o BRouter devolve.
 */
const R = 6371000;
const rad = Math.PI / 180;

/** Distância em metros entre dois pontos (fórmula de haversine). */
export function dist(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Distância curta em texto: "350 m", "2,4 km". */
export function distText(m: number) {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: m < 10000 ? 1 : 0 })} km`;
}

export interface Line {
  coords: number[];
  /** metros acumulados até cada ponto */
  acc: number[];
  total: number;
}

export function makeLine(coords: number[]): Line {
  const acc = [0];
  for (let i = 2; i + 1 < coords.length; i += 2) acc.push(acc[acc.length - 1] + dist(coords[i - 1], coords[i - 2], coords[i + 1], coords[i]));
  return { coords, acc, total: acc[acc.length - 1] ?? 0 };
}

export interface Snap {
  /** segmento (entre o ponto seg e o seg+1) */
  seg: number;
  /** ponto mais perto na rota */
  lat: number;
  lon: number;
  /** metros já percorridos na rota */
  along: number;
  /** metros da pessoa até a rota */
  off: number;
}

/**
 * Ponto da rota mais perto da pessoa. Procura primeiro para a frente de onde ela
 * estava (rotas que passam duas vezes pela mesma rua não voltam para trás).
 */
export function snap(line: Line, lat: number, lon: number, from = 0): Snap | null {
  const n = line.acc.length;
  if (n < 2) return null;
  const kx = Math.cos(lat * rad) * R * rad;
  const ky = R * rad;
  const best = (a: number, b: number) => {
    let out: Snap | null = null;
    for (let i = Math.max(0, a); i < Math.min(n - 1, b); i++) {
      const x1 = (line.coords[i * 2] - lon) * kx, y1 = (line.coords[i * 2 + 1] - lat) * ky;
      const x2 = (line.coords[i * 2 + 2] - lon) * kx, y2 = (line.coords[i * 2 + 3] - lat) * ky;
      const dx = x2 - x1, dy = y2 - y1;
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / l2)) : 0;
      const px = x1 + t * dx, py = y1 + t * dy;
      const off = Math.hypot(px, py);
      if (!out || off < out.off) {
        const seg = line.acc[i + 1] - line.acc[i];
        out = { seg: i, lon: lon + px / kx, lat: lat + py / ky, along: line.acc[i] + t * seg, off };
      }
    }
    return out;
  };
  const ahead = best(from - 3, from + 400);
  if (ahead && ahead.off < 40) return ahead;
  const all = best(0, n);
  return all && ahead && ahead.off <= all.off + 5 ? ahead : all;
}

/** Divide a rota no ponto em que a pessoa está: [já feito, falta]. */
export function split(line: Line, s: Snap): [[number, number][], [number, number][]] {
  const done: [number, number][] = [];
  const rest: [number, number][] = [[s.lon, s.lat]];
  for (let i = 0; i <= s.seg; i++) done.push([line.coords[i * 2], line.coords[i * 2 + 1]]);
  done.push([s.lon, s.lat]);
  for (let i = s.seg + 1; i < line.acc.length; i++) rest.push([line.coords[i * 2], line.coords[i * 2 + 1]]);
  return [done, rest];
}

/** Quantos metros fora da rota contam como "saiu do caminho". */
export function offLimit(profile: string, accuracy?: number | null) {
  const base = profile === 'car' ? 45 : 30;
  return base + Math.min(40, Math.max(0, accuracy ?? 0));
}
