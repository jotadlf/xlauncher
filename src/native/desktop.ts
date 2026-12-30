import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { SyncPlugin } from './sync';
import type { MapsPlugin } from '../modules/maps/native';
import type { LibraryBackend } from './library';
import type { MessagesPlugin } from './messages';
import type { StockPlugin } from './stock';
import type { RoutesPlugin } from '../modules/maps/routes';
import { hasWebcam, openWebcam } from '../desktop/webcam';

/** QR: pela webcam se tiver; sem webcam (ou se preferir), de uma imagem. */
async function scanQr(title: string): Promise<{ text: string | null }> {
  if (await hasWebcam()) {
    const r = await openWebcam('qr', title);
    if (!r) return { text: null };
    if (r.kind === 'qr') return { text: r.text };
  }
  return { text: await invoke<string | null>('qr_scan_image') };
}

/**
 * Estoa para PC (Tauri): as mesmas interfaces dos plugins Android,
 * implementadas em Rust (src-tauri/src). As telas são as mesmas do celular.
 */

const noop = async () => {};

export const desktopSync: SyncPlugin = {
  info: () => invoke('sync_info'),
  setEnabled: (o) => invoke('sync_set_enabled', { value: o.value }),
  setWifiOnly: noop, // no PC não se aplica
  setChargingOnly: noop,
  api: (o) => invoke('sync_api', { o: { method: o.method, path: o.path, body: o.body ?? null, timeout: o.timeout ?? null } }),
  qr: async (o) => ({ dataUrl: await invoke<string>('sync_qr', { text: o.text }) }),
  scan: () => scanQr('Ler o QR do outro aparelho'),
  openStorageSettings: noop,
  openBatterySettings: noop,
  requestNotifications: noop,
  log: async () => ({ text: await invoke<string>('sync_log') }),
  importIdentity: async () => {
    throw new Error('Não disponível no PC.');
  },
  exportIdentity: async (o) => ({ path: await invoke<string>('sync_export', { path: o.path }) }),
  space: (o) => invoke('sync_space', { id: o.id, paths: o.paths }),
};

export const desktopMaps: MapsPlugin = {
  info: () => invoke('maps_info'),
  remove: async (o) => ({ removed: await invoke<boolean>('maps_remove', { id: o?.id ?? null }) }),
  download: async (o) => ({ id: await invoke<number>('maps_download', { url: o.url, id: o.id ?? null }) }),
  cancelDownload: () => invoke('maps_cancel'),
  downloadMany: (o) => invoke('maps_download_many', { id: o.id, items: o.items }),
  cancelMany: () => invoke('maps_cancel_many'),
  pickFolder: async (o) => ({ changed: await invoke<boolean>('maps_pick_folder', { reset: o?.reset ?? false }) }),
  pickFile: async () => {
    try {
      return await invoke<{ size: number; id: string }>('maps_pick_file');
    } catch (e) {
      if (e === 'CANCELED') throw Object.assign(new Error('Cancelado'), { code: 'CANCELED' });
      throw new Error(String(e));
    }
  },
  read: async (o) => ({ data: await invoke<string>('maps_read', { offset: o.offset, length: o.length, id: o.id ?? null }) }),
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

/**
 * Mensagens no PC: núcleo do Briar (briar-headless) com as Mensagens do Estoa
 * dentro (pc/briar-estoa/EstoaEngine.java, mesma lógica do Android). A senha,
 * a trava e o pânico ficam em src-tauri/src/messages.rs. O PC não tem câmera,
 * GPS nem caixa postal.
 */
function makeDesktopMessages(): MessagesPlugin {
  type Ev = { what: string; contactId?: number; state?: string; group?: string };
  const listeners = new Set<(ev: Ev) => void>();
  const fire = (ev: Ev) => listeners.forEach((l) => l(ev));
  let ws: WebSocket | null = null;
  let timer: number | undefined;
  let lastState = '';
  const call = <T,>(method: string, args?: Record<string, unknown>) => invoke<T>('msg_call', { method, args: args ?? {} });

  const connect = async () => {
    if (ws && ws.readyState <= 1) return;
    try {
      const e = await invoke<{ url: string; token: string }>('msg_events');
      if (!e.token) return;
      ws = new WebSocket(e.url);
      ws.onopen = () => ws?.send(e.token);
      ws.onmessage = (m) => {
        try {
          const d = JSON.parse(String(m.data)) as { name?: string; data?: { what?: string; contactId?: number; group?: string } };
          const n = d.name ?? '';
          // Avisos das Mensagens do Estoa (mesmos nomes do Android); os do núcleo só servem de reforço
          if (n === 'EstoaChanged' && d.data?.what) fire({ what: d.data.what, contactId: d.data.contactId, group: d.data.group });
          else if (/MessagesSent|MessagesAcked/.test(n)) fire({ what: 'sent', contactId: d.data?.contactId });
        } catch {
          /* ignora */
        }
      };
      ws.onclose = () => {
        ws = null;
      };
    } catch {
      /* núcleo fora do ar */
    }
  };

  // Estado do núcleo e do Tor: confere a cada 2 s enquanto alguém escuta.
  const tick = async () => {
    try {
      const s = await invoke<{ state: string; tor?: string }>('msg_status');
      const k = s.state + ':' + (s.tor ?? '');
      if (k !== lastState) {
        lastState = k;
        fire({ what: 'state', state: s.state });
      }
      if (s.state === 'running') connect();
    } catch {
      /* ignora */
    }
  };

  const unsupported = (what: string) => async () => {
    throw new Error(what);
  };

  return {
    status: () => invoke('msg_status'),
    createAccount: (o) => invoke('msg_create_account', { name: o.name, password: o.password }),
    signIn: (o) => invoke('msg_sign_in', { password: o.password }),
    shutdown: () => invoke('msg_shutdown'),
    profile: () => call('profile'),
    contacts: () => call('contacts'),
    addContact: (o) => call('addContact', { link: o.link, alias: o.alias }),
    // PC: ainda não (o núcleo do PC ganha depois); a tela usa o QR de dois lados
    invite: () => Promise.reject(new Error('Convite único ainda não chegou ao PC')),
    removePending: (o) => call('removePending', { id: o.id }),
    removeContact: (o) => call('removeContact', { id: o.id }),
    clearChat: (o) => call('clearChat', { id: o.id }),
    renameContact: (o) => call('renameContact', { id: o.id, alias: o.alias }),
    messages: (o) => call('messages', { id: o.id }),
    setOpen: noop, // as recebidas viram lidas ao abrir a conversa (messages)
    send: (o) => call('send', { id: o.id, text: o.text }),
    mailbox: async () => ({ paired: false }),
    pairMailbox: unsupported('A caixa postal ainda não existe no Estoa'),
    unpairMailbox: noop,
    askNotifications: noop,
    batteryInfo: async () => ({ ignoring: true }),
    torPower: async () => ({ mobile: true, onlyCharging: false, charging: true }),
    setTorPower: async () => ({ mobile: true, onlyCharging: false, charging: true }), // no PC não se aplica
    askBattery: noop,
    openBriar: unsupported('Abrir o app Briar só no celular'),
    qr: async (o) => ({ dataUrl: await invoke<string>('sync_qr', { text: o.text }) }),
    scan: (o) => scanQr(o.prompt ?? 'Ler o QR'),
    // O PC não tem GPS: só recebe e mostra a localização de quem compartilha
    startSharing: unsupported('O PC não tem GPS para mandar a sua localização'),
    stopSharing: noop,
    sendLocationNow: noop,
    sendImageFromGallery: (o) => invoke('msg_send_image', { id: o.id, text: o.text ?? null, avatar: !!o.avatar }),
    // Webcam: a foto vai da memória direto para o núcleo (não passa pelo disco)
    sendImageFromCamera: async (o) => {
      const r = await openWebcam('photo', o.avatar ? 'Foto de perfil' : 'Foto para enviar');
      if (!r) return { cancelled: true };
      if (r.kind === 'file') return invoke('msg_send_image', { id: o.id, text: o.text ?? null, avatar: !!o.avatar });
      if (r.kind !== 'photo') return { cancelled: true };
      return invoke('msg_send_photo', { id: o.id, text: o.text ?? null, avatar: !!o.avatar, jpeg: r.jpeg });
    },
    image: (o) => call('image', { g: o.g, id: o.id, type: o.type }),
    groups: () => call('groups'),
    createGroup: (o) => call('createGroup', { name: o.name, contacts: o.contacts }),
    inviteToGroup: (o) => call('inviteToGroup', { group: o.group, contacts: o.contacts }),
    invitable: (o) => call('invitable', { group: o.group }),
    answerInvite: (o) => call('answerInvite', { contactId: o.contactId, group: o.group, accept: o.accept }),
    groupMessages: (o) => call('groupMessages', { group: o.group }),
    sendGroup: (o) => call('sendGroup', { group: o.group, text: o.text }),
    leaveGroup: (o) => call('leaveGroup', { group: o.group }),
    setOpenGroup: noop,
    deleteMessage: (o) => call('deleteMessage', { id: o.id, msg: o.msg, all: o.all }),
    editMessage: (o) => call('editMessage', { id: o.id, msg: o.msg, text: o.text }),
    groupLink: (o) => call('groupLink', { group: o.group }),
    resetGroupLink: (o) => call('resetGroupLink', { group: o.group }),
    joinGroup: (o) => call('joinGroup', { code: o.code }),
    debugLog: () => invoke('msg_debug_log'),
    clearCrash: noop,
    // No PC o pânico apaga só as Mensagens (decisão dele)
    panic: async (o) => {
      await invoke('msg_panic', { confirm: o.confirm });
      fire({ what: 'state', state: 'no_account' });
    },
    setSecure: noop,
    // Copia e limpa a área de transferência depois de 60 s (se ainda for o mesmo texto)
    copy: async (o) => {
      await navigator.clipboard.writeText(o.text);
      window.setTimeout(() => {
        navigator.clipboard.readText().then((t) => { if (t === o.text) navigator.clipboard.writeText(''); }).catch(() => {});
      }, 60_000);
    },
    addListener: (async (_event: string, fn: (ev: Ev) => void) => {
      listeners.add(fn);
      if (!timer) {
        tick();
        timer = window.setInterval(tick, 2000);
      }
      return {
        remove: async () => {
          listeners.delete(fn);
          if (!listeners.size && timer) {
            clearInterval(timer);
            timer = undefined;
          }
        },
      };
    }) as MessagesPlugin['addListener'],
  };
}

export const desktopMessages = makeDesktopMessages();

/** Rotas sem internet: BRouter no Java do Estoa (src-tauri/src/routes.rs). */
export const desktopRoutes: RoutesPlugin = {
  info: () => invoke('routes_info'),
  download: (o) => invoke('routes_download', { id: o.id, files: o.files }),
  cancelDownload: () => invoke('routes_cancel'),
  remove: (o) => invoke('routes_remove', { names: o.names ?? null }),
  route: (o) => invoke('routes_route', { from: o.from, to: o.to, profile: o.profile }),
};

/** Estoque: arquivo estoque-<aparelho>.json na pasta do Estoa (src-tauri/src/stock.rs). */
export const desktopStock: StockPlugin = {
  dir: () => invoke('stock_dir'),
  readAll: () => invoke('stock_read_all'),
  write: (o) => invoke('stock_write', { name: o.name, text: o.text }),
};
