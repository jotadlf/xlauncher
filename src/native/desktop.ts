import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { SyncPlugin } from './sync';
import type { MapsPlugin } from '../modules/maps/native';

/**
 * Estoa para PC (Tauri): as mesmas interfaces dos plugins Android,
 * implementadas em Rust (src-tauri/src). As telas são as mesmas do celular.
 */

const noop = async () => {};

export const desktopSync: SyncPlugin = {
  info: () => invoke('sync_info'),
  setEnabled: (o) => invoke('sync_set_enabled', { value: o.value }),
  setWifiOnly: noop, // no PC não se aplica
  api: (o) => invoke('sync_api', { o: { method: o.method, path: o.path, body: o.body ?? null, timeout: o.timeout ?? null } }),
  qr: async (o) => ({ dataUrl: await invoke<string>('sync_qr', { text: o.text }) }),
  scan: async () => ({ text: null }), // PC sem câmera: cole o ID
  openStorageSettings: noop,
  openBatterySettings: noop,
  requestNotifications: noop,
  log: async () => ({ text: await invoke<string>('sync_log') }),
  importIdentity: async () => {
    throw new Error('Não disponível no PC.');
  },
  exportIdentity: async (o) => ({ path: await invoke<string>('sync_export', { path: o.path }) }),
};

export const desktopMaps: MapsPlugin = {
  info: () => invoke('maps_info'),
  remove: async () => ({ removed: await invoke<boolean>('maps_remove') }),
  download: async (o) => ({ id: await invoke<number>('maps_download', { url: o.url }) }),
  cancelDownload: () => invoke('maps_cancel'),
  pickFile: async () => {
    try {
      return { size: await invoke<number>('maps_pick_file') };
    } catch (e) {
      if (e === 'CANCELED') throw Object.assign(new Error('Cancelado'), { code: 'CANCELED' });
      throw new Error(String(e));
    }
  },
  read: async (o) => ({ data: await invoke<string>('maps_read', { offset: o.offset, length: o.length }) }),
  startLocation: async () => ({ gps: false, network: false }),
  stopLocation: noop,
  openLocationSettings: noop,
  addListener: (async (event: string, fn: (e: never) => void) => {
    const un = await listen('maps:' + event, (ev) => fn(ev.payload as never));
    return { remove: async () => un() };
  }) as MapsPlugin['addListener'],
};
