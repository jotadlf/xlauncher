import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { SyncPlugin } from './sync';
import type { MapsPlugin } from '../modules/maps/native';
import type { LibraryBackend } from './library';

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

export const desktopLibrary: LibraryBackend = {
  list: () => invoke('library_list'),
  sources: () => invoke('library_sources'),
  addFolder: () => invoke('library_add_folder'),
  addFile: () => invoke('library_add_file'),
  removeSource: (o) => invoke('library_remove_source', { key: o.key }),
  deleteBook: (o) => invoke('library_delete_book', { id: o.id }),
  suggest: (o) => invoke('library_suggest', { id: o.id, text: o.text, limit: o.limit ?? null }),
  search: (o) => invoke('library_search', { id: o.id, text: o.text, start: o.start ?? null, count: o.count ?? null }),
  random: (o) => invoke('library_random', { id: o.id }),
  catalog: (o) => invoke('library_catalog', { query: o.query }),
  download: (o) => invoke('library_download', { url: o.url, title: o.title }),
  downloads: () => invoke('library_downloads'),
  cancelDownload: (o) => invoke('library_cancel_download', { id: o.id }),
};
