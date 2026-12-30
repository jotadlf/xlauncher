import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isDesktop } from '../../platform';
import { desktopMaps } from '../../native/desktop';

export interface DownloadState {
  status: 'baixando' | 'pausado' | 'ok' | 'erro';
  done: number;
  total: number;
  reason?: number;
  /** Qual mapa está baixando (id do catálogo). */
  id?: string;
}

export interface MapFile {
  id: string;
  size: number;
  updated?: number;
  /** No cartão microSD. */
  card?: boolean;
}

export interface MapInfo {
  exists: boolean;
  size: number;
  path?: string;
  source?: string | null;
  updated?: number;
  download?: DownloadState;
  /** Mapas no aparelho (Android e PC). Sem esta lista (versão antiga), é o de Goiás. */
  maps?: MapFile[];
  /** Android: celular ou cartão microSD. */
  storage?: StorageInfo;
  /** Android: vários mapas baixando juntos (ex.: Brasil completo). */
  bulk?: BulkState;
}

export interface StorageInfo {
  hasCard: boolean;
  card: boolean;
  phoneFree: number;
  cardFree?: number;
  /** PC: pasta dos novos mapas e rotas (no lugar do cartão microSD) */
  folder?: string;
  defaultFolder?: boolean;
}

export interface BulkState {
  id: string;
  status: 'baixando' | 'pausado' | 'ok' | 'erro';
  done: number;
  total: number;
  count: number;
  finished: number;
  failed?: number;
}

export interface Fix {
  lat: number;
  lon: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  provider?: string;
  time?: number;
}

export interface MapsPlugin {
  info(): Promise<MapInfo>;
  remove(opts?: { id?: string }): Promise<{ removed: boolean }>;
  download(opts: { url: string; id?: string; mobileData?: boolean }): Promise<{ id: number }>;
  cancelDownload(): Promise<void>;
  /** Android e PC. */
  downloadMany?(opts: { id: string; items: { id: string; url: string }[]; mobileData?: boolean }): Promise<void>;
  cancelMany?(): Promise<void>;
  setStorage?(opts: { card: boolean }): Promise<StorageInfo>;
  /** Só PC: escolhe a pasta dos mapas e rotas; reset volta à pasta do Estoa. */
  pickFolder?(opts?: { reset?: boolean }): Promise<{ changed: boolean }>;
  pickFile(): Promise<{ size: number; id?: string }>;
  read(opts: { offset: number; length: number; id?: string }): Promise<{ data: string }>;
  startLocation(): Promise<{ gps: boolean; network: boolean }>;
  stopLocation(): Promise<void>;
  openLocationSettings(): Promise<void>;
  addListener(event: 'location', fn: (f: Fix) => void): Promise<PluginListenerHandle>;
  addListener(event: 'copyProgress', fn: (e: { done: number }) => void): Promise<PluginListenerHandle>;
}

/** Celular: plugin Java (maps/MapsPlugin.java). PC: Rust (src-tauri/src/maps.rs). */
export const isNative = Capacitor.isNativePlatform() || isDesktop;
export const Maps: MapsPlugin = isDesktop ? desktopMaps : registerPlugin<MapsPlugin>('Maps');

/** Mapa de Goiás gerado pelo workflow "Mapa de Goiás" (.github/workflows/mapa-goias.yml). */
export const DEFAULT_MAP_URL = "https://github.com/jotadlf/xlauncher/releases/download/mapa-goias/goias.pmtiles";

/** Lista os mapas no aparelho. */
export function mapsOf(i: MapInfo | null): MapFile[] {
  if (!i) return [];
  if (i.maps) return i.maps;
  return i.exists ? [{ id: 'goias', size: i.size, updated: i.updated }] : [];
}

/** GPS: nativo no celular; no navegador usa navigator.geolocation. */
/** PC sem GPS: a posição é a que ele marcou no mapa ("Estou aqui"). Fica só neste PC. */
const HERE = 'estoa.maps.aqui';
export function getHere(): Fix | null {
  try {
    const v = JSON.parse(localStorage.getItem(HERE) ?? 'null');
    return v && typeof v.lat === 'number' && typeof v.lon === 'number' ? { lat: v.lat, lon: v.lon, accuracy: 30, heading: null, speed: null } : null;
  } catch {
    return null;
  }
}
export function setHere(p: { lat: number; lon: number } | null) {
  if (p) localStorage.setItem(HERE, JSON.stringify({ lat: p.lat, lon: p.lon }));
  else localStorage.removeItem(HERE);
  window.dispatchEvent(new Event('estoaaqui'));
}

export async function watchLocation(onFix: (f: Fix) => void, onError: (msg: string) => void): Promise<() => void> {
  if (isDesktop) {
    const send = () => {
      const h = getHere();
      if (h) onFix(h);
      else onError('O PC não tem GPS. Clique com o botão direito onde você está e escolha Estou aqui.');
    };
    send();
    window.addEventListener('estoaaqui', send);
    return () => window.removeEventListener('estoaaqui', send);
  }
  if (isNative) {
    const h = await Maps.addListener('location', onFix);
    try {
      const r = await Maps.startLocation();
      if (!r.gps && !r.network) onError('Localização desligada no aparelho');
    } catch (e) {
      h.remove();
      throw e;
    }
    return () => {
      h.remove();
      Maps.stopLocation().catch(() => {});
    };
  }
  if (!('geolocation' in navigator)) throw new Error('Sem GPS neste aparelho');
  const id = navigator.geolocation.watchPosition(
    (p) => onFix({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, heading: p.coords.heading, speed: p.coords.speed }),
    (e) => onError(e.message),
    { enableHighAccuracy: true },
  );
  return () => navigator.geolocation.clearWatch(id);
}
