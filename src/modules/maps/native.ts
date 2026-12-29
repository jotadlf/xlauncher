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
}

export interface MapInfo {
  exists: boolean;
  size: number;
  path?: string;
  source?: string | null;
  updated?: number;
  download?: DownloadState;
  /** Mapas no aparelho (Android). O PC ainda guarda um só: sem esta lista, é o de Goiás. */
  maps?: MapFile[];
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

/** Lista os mapas no aparelho, também no PC (que ainda guarda um só). */
export function mapsOf(i: MapInfo | null): MapFile[] {
  if (!i) return [];
  if (i.maps) return i.maps;
  return i.exists ? [{ id: 'goias', size: i.size, updated: i.updated }] : [];
}

/** GPS: nativo no celular; no navegador usa navigator.geolocation. */
export async function watchLocation(onFix: (f: Fix) => void, onError: (msg: string) => void): Promise<() => void> {
  if (isDesktop) throw new Error('Sem GPS no PC');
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
