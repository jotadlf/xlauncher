import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isDesktop } from '../platform';
import { desktopMessages } from './desktop';

/** Etapa 5: ponte com o núcleo do Briar (android/.../messages/MessagesPlugin.java). */

export type MsgState = 'no_account' | 'locked' | 'starting' | 'running' | 'error';

export interface MsgStatus {
  state: MsgState;
  error?: string | null;
  lifecycle?: string;
  /** Estado do Tor e do Wi-Fi local: ACTIVE, ENABLING, INACTIVE, DISABLED... */
  tor?: string;
  wifi?: string;
}

export interface Contact {
  id: number;
  name: string;
  realName: string;
  connected: boolean;
  unread: number;
  count: number;
  last: number;
  /** Eu compartilho minha localização com essa pessoa */
  sharing?: boolean;
  /** Última localização que essa pessoa mandou */
  loc?: { lat: number; lon: number; acc?: number; time: number };
}

/** Uma pessoa no app Família. */
export interface FamilyPerson {
  id: number;
  name: string;
  connected: boolean;
  /** Eu mando a minha posição para ela */
  sharing: boolean;
  /** time: quando o GPS leu. at: quando a pessoa mandou. */
  loc?: { lat: number; lon: number; acc?: number; time: number; at?: number; battery?: number };
  problem?: { text: string; time: number };
  stoppedAt?: number;
}

export interface Pending {
  id: string;
  alias: string;
  state: 'WAITING_FOR_CONNECTION' | 'OFFLINE' | 'CONNECTING' | 'ADDING_CONTACT' | 'FAILED';
  time: number;
}

export interface Message {
  id: string;
  time: number;
  local: boolean;
  sent: boolean;
  seen: boolean;
  kind: 'text' | 'other';
  text?: string | null;
  attachments?: number;
  images?: { g: string; id: string; type: string }[];
}

export interface Mailbox {
  paired: boolean;
  lastSuccess?: number;
  lastAttempt?: number;
  failures?: number;
  problem?: boolean;
}

export interface MessagesPlugin {
  status(): Promise<MsgStatus>;
  createAccount(o: { name: string; password: string }): Promise<void>;
  signIn(o: { password: string }): Promise<void>;
  shutdown(): Promise<void>;
  profile(): Promise<{ name: string; link: string }>;
  contacts(): Promise<{ contacts: Contact[]; pending: Pending[] }>;
  addContact(o: { link: string; alias: string }): Promise<void>;
  removePending(o: { id: string }): Promise<void>;
  removeContact(o: { id: number }): Promise<void>;
  clearChat(o: { id: number }): Promise<{ all: boolean }>;
  renameContact(o: { id: number; alias: string | null }): Promise<void>;
  messages(o: { id: number }): Promise<{ messages: Message[] }>;
  setOpen(o: { id: number }): Promise<void>;
  send(o: { id: number; text: string }): Promise<void>;
  mailbox(): Promise<Mailbox>;
  pairMailbox(o: { text: string }): Promise<void>;
  unpairMailbox(): Promise<void>;
  askNotifications(): Promise<void>;
  batteryInfo(): Promise<{ ignoring: boolean }>;
  askBattery(): Promise<void>;
  openBriar(): Promise<void>;
  qr(o: { text: string }): Promise<{ dataUrl: string }>;
  scan(o: { prompt?: string }): Promise<{ text: string | null }>;
  family(): Promise<{ people: FamilyPerson[] }>;
  askFamily(): Promise<void>;
  startSharing(o: { id: number }): Promise<void>;
  stopSharing(o: { id: number }): Promise<void>;
  sendImageFromGallery(o: { id: number; text?: string }): Promise<{ cancelled?: boolean }>;
  sendImageFromCamera(o: { id: number; text?: string }): Promise<{ cancelled?: boolean }>;
  image(o: { g: string; id: string; type: string }): Promise<{ ready: boolean; dataUrl?: string }>;
  debugLog(o: { logcat?: boolean }): Promise<{ crash?: string | null; recent: string; logcat: string }>;
  clearCrash(): Promise<void>;
  addListener(
    event: 'changed',
    fn: (ev: { what: string; contactId?: number; state?: string }) => void,
  ): Promise<PluginListenerHandle>;
}

/** Versão de navegador, para ver a tela no PC com `npm run dev`. */
function makeMock(): MessagesPlugin {
  let state: MsgState = 'no_account';
  let name = '';
  const contacts: Contact[] = [];
  const pending: Pending[] = [];
  const msgs = new Map<number, Message[]>();
  const listeners: ((ev: { what: string }) => void)[] = [];
  const fire = (what: string) => listeners.forEach((l) => l({ what }));
  return {
    async status() {
      return { state, tor: state === 'running' ? 'ACTIVE' : undefined, wifi: 'INACTIVE' };
    },
    async createAccount(o) {
      name = o.name;
      state = 'starting';
      setTimeout(() => { state = 'running'; fire('state'); }, 600);
    },
    async signIn() { state = 'running'; },
    async shutdown() { state = 'locked'; fire('state'); },
    async profile() {
      return { name, link: 'briar://aaaademo4wq3k2l7vjbqd5f6q2h7fxw4nqmyqwc3j5z3g4j2ytvbke' };
    },
    async contacts() { return { contacts, pending }; },
    async addContact(o) {
      const id = contacts.length + 1;
      contacts.push({ id, name: o.alias, realName: o.alias, connected: true, unread: 0, count: 0, last: Date.now() });
      msgs.set(id, []);
      fire('contacts');
    },
    async removePending(o) { pending.splice(pending.findIndex((p) => p.id === o.id), 1); fire('contacts'); },
    async removeContact(o) { contacts.splice(contacts.findIndex((c) => c.id === o.id), 1); fire('contacts'); },
    async clearChat(o) { msgs.set(o.id, []); fire('sent'); return { all: true }; },
    async renameContact(o) { const c = contacts.find((c) => c.id === o.id); if (c && o.alias) c.name = o.alias; fire('contacts'); },
    async messages(o) { return { messages: msgs.get(o.id) ?? [] }; },
    async setOpen() {},
    async send(o) {
      const list = msgs.get(o.id) ?? [];
      list.push({ id: String(Math.random()), time: Date.now(), local: true, sent: true, seen: false, kind: 'text', text: o.text });
      msgs.set(o.id, list);
      fire('sent');
    },
    async mailbox() { return { paired: false }; },
    async pairMailbox() { throw new Error('Só no celular'); },
    async unpairMailbox() {},
    async askNotifications() {},
    async batteryInfo() { return { ignoring: false }; },
    async askBattery() {},
    async openBriar() { throw new Error('Briar não instalado'); },
    async qr() {
      return { dataUrl: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="white"/><rect x="1" y="1" width="3" height="3"/><rect x="6" y="1" width="3" height="3"/><rect x="1" y="6" width="3" height="3"/><rect x="5" y="5" width="2" height="2"/></svg>') };
    },
    async family() {
      const min = 60000;
      const now = Date.now();
      const people: FamilyPerson[] = [
        { id: 901, name: 'Pessoa A', connected: true, sharing: true, loc: { lat: -17.8814, lon: -51.7144, acc: 12, time: now - 4 * min, at: now - 4 * min, battery: 82 } },
        { id: 902, name: 'Pessoa B', connected: false, sharing: true, loc: { lat: -17.89, lon: -51.72, acc: 40, time: now - 70 * min, at: now - 70 * min, battery: 14 } },
        { id: 903, name: 'Pessoa C', connected: false, sharing: false, loc: { lat: -16.68, lon: -49.26, time: now - 300 * min, at: now - 300 * min }, problem: { text: 'Localização desligada no celular', time: now - 20 * min } },
        { id: 904, name: 'Pessoa D', connected: false, sharing: false, stoppedAt: now - 90 * min },
      ];
      return { people: state === 'running' ? people : [] };
    },
    async askFamily() {},
    async startSharing(o) { const c = contacts.find((c) => c.id === o.id); if (c) c.sharing = true; fire('contacts'); },
    async stopSharing(o) { const c = contacts.find((c) => c.id === o.id); if (c) c.sharing = false; fire('contacts'); },
    async sendImageFromGallery() { return { cancelled: true }; },
    async sendImageFromCamera() { return { cancelled: true }; },
    async image() { return { ready: false }; },
    async debugLog() { return { crash: null, recent: '(navegador)', logcat: '' }; },
    async clearCrash() {},
    async scan() { return { text: 'briar://bbbbdemooutrapessoa4wq3k2l7vjbqd5f6q2h7fxw4nqmyqw' }; },
    async addListener(_e, fn) {
      listeners.push(fn);
      return { remove: async () => { listeners.splice(listeners.indexOf(fn), 1); } };
    },
  };
}

export const Messages: MessagesPlugin = Capacitor.isNativePlatform()
  ? registerPlugin<MessagesPlugin>('Messages')
  : isDesktop
    ? desktopMessages
    : makeMock();

export function errMsg(e: unknown): string {
  const m = (e as { message?: string })?.message;
  return m || String(e);
}
