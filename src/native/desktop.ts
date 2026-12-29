import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { SyncPlugin } from './sync';
import type { MapsPlugin } from '../modules/maps/native';
import type { LibraryBackend } from './library';
import type { MessagesPlugin } from './messages';
import type { StockPlugin } from './stock';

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
  scan: async () => ({ text: await invoke<string | null>('qr_scan_image') }), // PC: QR de uma imagem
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
  remove: async (o) => ({ removed: await invoke<boolean>('maps_remove', { id: o?.id ?? null }) }),
  download: async (o) => ({ id: await invoke<number>('maps_download', { url: o.url, id: o.id ?? null }) }),
  cancelDownload: () => invoke('maps_cancel'),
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

/** Mensagens: núcleo do Briar para PC (src-tauri/src/messages.rs). Sem caixa postal, câmera e GPS. */
function makeDesktopMessages(): MessagesPlugin {
  type Ev = { what: string; contactId?: number; state?: string };
  const listeners = new Set<(ev: Ev) => void>();
  const fire = (ev: Ev) => listeners.forEach((l) => l(ev));
  let ws: WebSocket | null = null;
  let timer: number | undefined;
  let lastState = '';

  const connect = async () => {
    if (ws && ws.readyState <= 1) return;
    try {
      const e = await invoke<{ url: string; token: string }>('msg_events');
      if (!e.token) return;
      ws = new WebSocket(e.url);
      ws.onopen = () => {
        ws?.send(e.token);
        // Posições que chegaram antes de a tela ligar (ou com o Estoa fechado)
        invoke<{ contacts: { id: number }[] }>('msg_contacts')
          .then((r) => Promise.all(r.contacts.map((c) => invoke('msg_received', { id: c.id }).catch(() => {}))))
          .then(() => fire({ what: 'contacts' }))
          .catch(() => {});
      };
      ws.onmessage = (m) => {
        try {
          const d = JSON.parse(String(m.data)) as { name?: string; data?: { contactId?: number; text?: string | null } };
          const n = d.name ?? '';
          const cid = d.data?.contactId;
          // Posição de quem compartilha: guarda e apaga a anterior antes de avisar a tela
          if (n === 'ConversationMessageReceivedEvent' && cid != null && d.data?.text?.startsWith('📍 Estoa ·')) {
            invoke('msg_received', { id: cid })
              .catch(() => {})
              .finally(() => fire({ what: 'contacts', contactId: cid }));
          } else if (/Message|MessagesSent|MessagesAcked/.test(n)) fire({ what: 'message', contactId: cid });
          else fire({ what: 'contacts', contactId: d.data?.contactId });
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
    throw new Error(what + ' ainda não existe no Estoa para PC.');
  };

  return {
    status: () => invoke('msg_status'),
    createAccount: (o) => invoke('msg_create_account', { name: o.name, password: o.password }),
    signIn: (o) => invoke('msg_sign_in', { password: o.password }),
    shutdown: () => invoke('msg_shutdown'),
    profile: () => invoke('msg_profile'),
    contacts: () => invoke('msg_contacts'),
    addContact: (o) => invoke('msg_add_contact', { link: o.link, alias: o.alias }),
    removePending: (o) => invoke('msg_remove_pending', { id: o.id }),
    removeContact: (o) => invoke('msg_remove_contact', { id: o.id }),
    clearChat: (o) => invoke('msg_clear_chat', { id: o.id }),
    renameContact: (o) => invoke('msg_rename_contact', { id: o.id, alias: o.alias }),
    messages: (o) => invoke('msg_messages', { id: o.id }),
    setOpen: (o) => invoke('msg_set_open', { id: o.id }),
    send: (o) => invoke('msg_send', { id: o.id, text: o.text }),
    mailbox: async () => ({ paired: false }),
    pairMailbox: unsupported('A caixa postal'),
    unpairMailbox: noop,
    askNotifications: noop,
    batteryInfo: async () => ({ ignoring: true }),
    askBattery: noop,
    openBriar: unsupported('Abrir o app Briar'),
    qr: async (o) => ({ dataUrl: await invoke<string>('sync_qr', { text: o.text }) }),
    scan: async () => ({ text: await invoke<string | null>('qr_scan_image') }), // PC: QR de uma imagem
    // O PC não tem GPS: só recebe e mostra a localização de quem compartilha
    startSharing: unsupported('Mandar a sua localização (o PC não tem GPS)'),
    stopSharing: noop,
    sendLocationNow: noop,
    sendImageFromGallery: (o) =>
      o.avatar ? unsupported('Foto de perfil')() : invoke('msg_send_image', { id: o.id, text: o.text ?? null }),
    sendImageFromCamera: unsupported('Tirar foto (o PC não tem câmera)'),
    image: (o) => invoke('msg_image', { g: o.g, id: o.id, kind: o.type }),
    // Grupos e foto de perfil: primeiro no Android; o PC copia depois
    groups: async () => ({ groups: [], invitations: [] }),
    createGroup: unsupported('Criar grupo'),
    inviteToGroup: unsupported('Convidar para o grupo'),
    invitable: async () => ({ contacts: [] }),
    answerInvite: unsupported('Responder convite de grupo'),
    groupMessages: unsupported('Grupos'),
    sendGroup: unsupported('Grupos'),
    leaveGroup: unsupported('Grupos'),
    setOpenGroup: noop,
    deleteMessage: unsupported('Apagar uma mensagem'),
    editMessage: unsupported('Editar mensagem'),
    groupLink: unsupported('Convidar para o grupo'),
    resetGroupLink: noop,
    joinGroup: unsupported('Entrar em grupo'),
    debugLog: () => invoke('msg_debug_log'),
    clearCrash: noop,
    panic: unsupported('Apagar tudo'),
    setSecure: noop,
    copy: (o) => navigator.clipboard.writeText(o.text),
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

/** Estoque: arquivo estoque-<aparelho>.json na pasta do Estoa (src-tauri/src/stock.rs). */
export const desktopStock: StockPlugin = {
  dir: () => invoke('stock_dir'),
  readAll: () => invoke('stock_read_all'),
  write: (o) => invoke('stock_write', { name: o.name, text: o.text }),
};
