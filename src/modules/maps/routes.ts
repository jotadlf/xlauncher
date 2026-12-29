import { Capacitor, registerPlugin } from '@capacitor/core';
import { isDesktop } from '../../platform';
import { desktopRoutes } from '../../native/desktop';

/**
 * Rotas sem internet (BRouter, no Android: routing/RoutesPlugin.java).
 * Um pacote de rotas = alguns pedaços .rd5 de 5° x 5° do mapa de ruas,
 * publicados no release "rotas" pelo workflow "Rotas offline" (rotas.yml).
 */
export type Perfil = 'car' | 'foot' | 'bike';

export const PERFIS: { id: Perfil; nome: string }[] = [
  { id: 'car', nome: 'Carro' },
  { id: 'foot', nome: 'A pé' },
  { id: 'bike', nome: 'Bicicleta' },
];

export interface RouteResult {
  /** lon, lat, lon, lat... */
  coords: number[];
  meters: number;
  seconds: number;
  ascend: number;
  profile: Perfil;
  ms: number;
}

export interface RouteDownload {
  id: string;
  status: 'baixando' | 'pausado' | 'ok' | 'erro';
  done: number;
  total: number;
  count: number;
  finished: number;
  reason?: number;
}

export interface RouteFile {
  name: string;
  size: number;
  updated?: number;
}

export interface RoutesPlugin {
  info(): Promise<{ files: RouteFile[]; download?: RouteDownload }>;
  download(opts: { id: string; files: { name: string; url: string }[]; mobileData?: boolean }): Promise<void>;
  cancelDownload(): Promise<void>;
  remove(opts: { names?: string[] }): Promise<{ removed: boolean }>;
  route(opts: { from: { lat: number; lon: number }; to: { lat: number; lon: number }; profile: Perfil }): Promise<RouteResult>;
}

/** Android: plugin Java. PC: Rust + BRouter no Java do Estoa (src-tauri/src/routes.rs). */
export const routesSupported = Capacitor.isNativePlatform() || isDesktop;
export const Routes: RoutesPlugin = isDesktop ? desktopRoutes : registerPlugin<RoutesPlugin>('Routes');

export interface PacoteRotas {
  id: string;
  nome: string;
  /** Pedaços do BRouter: canto sudoeste de cada quadrado de 5°. */
  pedacos: string[];
  size?: number;
  nota?: string;
}

export const RELEASE_ROTAS = 'https://github.com/jotadlf/xlauncher/releases/download/rotas/';

export const pacotesRotas: PacoteRotas[] = [
  {
    id: 'rotas-goias',
    nome: 'Rotas de Goiás e DF',
    pedacos: ['W55_S20', 'W50_S20', 'W55_S15', 'W50_S15'],
    size: 41067967,
    nota: 'Carro, a pé e bicicleta. Cobre também partes de MT, MS, MG, TO e BA.',
  },
];

export const arquivosDoPacote = (p: PacoteRotas) => p.pedacos.map((n) => ({ name: n + '.rd5', url: RELEASE_ROTAS + n + '.rd5' }));

export function km(m: number) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 100000 ? 1 : 0).replace('.', ',')} km`;
}

export function tempo(s: number) {
  const min = Math.max(1, Math.round(s / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
