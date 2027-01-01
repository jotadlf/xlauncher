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
  /** Tor em pausa pelas opções de bateria: 2 = fora da tomada, 4 = sem Wi-Fi (dados móveis) */
  torReasons?: number;
  /** Errou a senha várias vezes: ms até poder tentar de novo */
  waitMs?: number;
  /** PC: chave presa ao TPM (on), dá para prender (available) ou por que não dá */
  tpm?: 'on' | 'available' | 'no_tools' | 'no_access' | 'absent';
  /** PC: ele pediu o TPM; vale quando digitar a senha de novo */
  tpmWanted?: boolean;
}

export interface TorPower {
  /** Usar o Tor nos dados móveis (padrão: sim) */
  mobile: boolean;
  /** Tor só com o celular na tomada (padrão: não) */
  onlyCharging: boolean;
  charging: boolean;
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
  /** Quando minha última posição saiu para essa pessoa, e o problema da última tentativa */
  sentAt?: number;
  shareProblem?: string;
  /** Última localização que essa pessoa mandou */
  loc?: { lat: number; lon: number; acc?: number; time: number };
  /** Conversa trancada: fora da lista e sem aviso (abre com a senha) */
  locked?: boolean;
  /** Foto de perfil que a pessoa mandou pelo Briar */
  avatar?: ImageRef;
}

export interface ImageRef {
  g: string;
  id: string;
  type: string;
}

export interface Group {
  id: string;
  name: string;
  creator: string;
  /** Fui eu que criei (só o criador convida) */
  mine: boolean;
  dissolved: boolean;
  unread: number;
  count: number;
  last: number;
  /** Conversa trancada */
  locked?: boolean;
}

export interface GroupInvite {
  group: string;
  name: string;
  contactId: number;
  from: string;
}

export interface GroupMsg {
  id: string;
  time: number;
  local: boolean;
  author: string;
  authorId: string;
  avatar?: ImageRef;
  kind: 'text' | 'join';
  initial?: boolean;
  text?: string;
}

export interface GroupMember {
  name: string;
  creator: boolean;
  me: boolean;
  contact: boolean;
  avatar?: ImageRef;
}

export interface Pending {
  id: string;
  alias: string;
  state: 'WAITING_FOR_CONNECTION' | 'OFFLINE' | 'CONNECTING' | 'ADDING_CONTACT' | 'FAILED';
  time: number;
  /** Convite único lido por mim: sending | sent | old | failed */
  invite?: 'sending' | 'sent' | 'old' | 'failed';
}

export interface Message {
  id: string;
  time: number;
  local: boolean;
  sent: boolean;
  seen: boolean;
  kind: 'text' | 'other' | 'groupInvite' | 'groupAnswer';
  text?: string | null;
  /** Convite de grupo que chegou na conversa */
  groupName?: string;
  group?: string;
  answered?: boolean;
  accepted?: boolean;
  /** O texto foi trocado por quem mandou */
  edited?: boolean;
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
  profile(): Promise<{ name: string; link: string; avatar?: ImageRef }>;
  contacts(): Promise<{ contacts: Contact[]; pending: Pending[] }>;
  addContact(o: { link: string; alias: string }): Promise<void>;
  /** Convite único (estoa-convite:…): basta o outro ler. Vale 15 min, uma vez. */
  invite(): Promise<{ code: string; until: number }>;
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
  /** Bateria: quando o Tor fica ligado. Só no celular. */
  torPower(): Promise<TorPower>;
  setTorPower(o: { mobile?: boolean; onlyCharging?: boolean }): Promise<TorPower>;
  askBattery(): Promise<void>;
  openBriar(): Promise<void>;
  qr(o: { text: string }): Promise<{ dataUrl: string }>;
  scan(o: { prompt?: string }): Promise<{ text: string | null }>;
  startSharing(o: { id: number }): Promise<void>;
  stopSharing(o: { id: number }): Promise<void>;
  sendLocationNow(): Promise<void>;
  /** Com avatar: true, a imagem vira a sua foto de perfil (vai para todos os contatos). */
  sendImageFromGallery(o: { id: number; text?: string; avatar?: boolean }): Promise<{ cancelled?: boolean; avatar?: ImageRef }>;
  sendImageFromCamera(o: { id: number; text?: string; avatar?: boolean }): Promise<{ cancelled?: boolean; avatar?: ImageRef }>;
  groups(): Promise<{ groups: Group[]; invitations: GroupInvite[] }>;
  createGroup(o: { name: string; contacts: number[] }): Promise<{ id: string; inviteError?: string }>;
  inviteToGroup(o: { group: string; contacts: number[] }): Promise<void>;
  invitable(o: { group: string }): Promise<{ contacts: { id: number; name: string; status: string }[] }>;
  answerInvite(o: { contactId: number; group: string; accept: boolean }): Promise<void>;
  groupMessages(o: { group: string }): Promise<{ messages: GroupMsg[]; members: GroupMember[]; name: string; mine: boolean; dissolved: boolean }>;
  sendGroup(o: { group: string; text: string }): Promise<void>;
  leaveGroup(o: { group: string }): Promise<void>;
  setOpenGroup(o: { group: string | null }): Promise<void>;
  /** all: pede para o Estoa da outra pessoa apagar também (não vale para o app Briar). */
  deleteMessage(o: { id: number; msg: string; all: boolean }): Promise<void>;
  editMessage(o: { id: number; msg: string; text: string }): Promise<void>;
  /** QR/link do grupo (só quem criou): quem lê vira contato e entra sozinho. */
  groupLink(o: { group: string }): Promise<{ code: string; name: string }>;
  resetGroupLink(o: { group: string }): Promise<void>;
  /** sent = já era contato, pedido saiu; pending = quem criou precisa ler o seu QR. */
  joinGroup(o: { code: string }): Promise<{ state: 'sent' | 'pending'; name: string; contactId?: number }>;
  image(o: { g: string; id: string; type: string }): Promise<{ ready: boolean; dataUrl?: string }>;
  debugLog(o: { logcat?: boolean }): Promise<{ crash?: string | null; recent: string; logcat: string }>;
  clearCrash(): Promise<void>;
  /** Pânico: confirm tem que ser "APAGAR". all = apaga todos os dados do Estoa. No fim abre a tela de desinstalar. */
  panic(o: { confirm: string; all: boolean }): Promise<void>;
  /** Sem print e sem miniatura nos apps recentes. */
  setSecure(o: { on: boolean }): Promise<void>;
  /** Pedir a senha ao voltar ao Estoa depois de 1 min fora (só no celular). */
  lockOptions?(o?: { relockOnLeave?: boolean }): Promise<{ relockOnLeave: boolean }>;
  /** Locais marcados no Mapa (Casa, Trabalho...): avisa quando um contato entra ou sai. Android. */
  setPlaces?(o: { places: { id: string; name: string; lat: number; lon: number; r: number }[] }): Promise<void>;
  /** Tranca ou destranca uma conversa: key "c:<contato>" ou "g:<grupo>". Android. */
  lockChat?(o: { key: string; on: boolean }): Promise<void>;
  /** Código secreto das trancadas: sem code, só diz se existe; com code (e old para trocar), grava. */
  lockCode?(o?: { code?: string; old?: string }): Promise<{ has: boolean }>;
  /** Busca: código certo mostra as trancadas até hideLocked. */
  revealLocked?(o: { code: string }): Promise<{ ok: boolean }>;
  hideLocked?(): Promise<void>;
  /** Local marcado mandado a um contato pelo Chat Seguro (del: apagou). Android. */
  sendPlace?(o: { contactId: number; place: { id: string; name?: string; lat?: number; lon?: number; r?: number; del?: boolean } }): Promise<void>;
  /** Locais que os contatos compartilharam comigo (ofertas e aceitos). */
  sharedPlaces?(): Promise<{ places: SharedPlace[] }>;
  answerPlace?(o: { key: string; accept?: boolean; forget?: boolean }): Promise<void>;
  /** Copia marcando como sensível e limpa depois de 60 s. */
  copy(o: { text: string }): Promise<void>;
  addListener(
    event: 'changed',
    fn: (ev: { what: string; contactId?: number; state?: string }) => void,
  ): Promise<PluginListenerHandle>;
}

export interface SharedPlace {
  key: string;
  from: number;
  fromName: string;
  id: string;
  name?: string;
  lat?: number;
  lon?: number;
  r?: number;
  del?: boolean;
  state: 'offer' | 'accepted';
}

/** Versão de navegador, para ver a tela no PC com `npm run dev`. */
function makeMock(): MessagesPlugin {
  let state: MsgState = 'no_account';
  let name = '';
  const contacts: Contact[] = [];
  const pending: Pending[] = [];
  const msgs = new Map<number, Message[]>();
  const groups: { id: string; name: string; last: number; msgs: GroupMsg[] }[] = [];
  const listeners: ((ev: { what: string }) => void)[] = [];
  const fire = (what: string) => listeners.forEach((l) => l({ what }));
  const mockPower: TorPower = { mobile: true, onlyCharging: false, charging: false };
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
    async invite() { throw new Error('Só no celular'); },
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
    async torPower() { return { ...mockPower }; },
    async setTorPower(o) { Object.assign(mockPower, o); return { ...mockPower }; },
    async askBattery() {},
    async openBriar() { throw new Error('Briar não instalado'); },
    async qr() {
      return { dataUrl: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="white"/><rect x="1" y="1" width="3" height="3"/><rect x="6" y="1" width="3" height="3"/><rect x="1" y="6" width="3" height="3"/><rect x="5" y="5" width="2" height="2"/></svg>') };
    },
    async startSharing(o) { const c = contacts.find((c) => c.id === o.id); if (c) c.sharing = true; fire('contacts'); },
    async sendLocationNow() {},
    async stopSharing(o) { const c = contacts.find((c) => c.id === o.id); if (c) c.sharing = false; fire('contacts'); },
    async sendImageFromGallery() { return { cancelled: true }; },
    async sendImageFromCamera() { return { cancelled: true }; },
    async image() { return { ready: false }; },
    async groups() {
      return { groups: groups.map((g) => ({ id: g.id, name: g.name, creator: name, mine: true, dissolved: false, unread: 0, count: g.msgs.length, last: g.last })), invitations: [] };
    },
    async createGroup(o) {
      const id = 'g' + (groups.length + 1);
      groups.push({ id, name: o.name, last: Date.now(), msgs: [{ id: id + 'j', time: Date.now(), local: true, author: name, authorId: 'me', kind: 'join', initial: true }] });
      fire('groups');
      return { id };
    },
    async inviteToGroup() {},
    async invitable() { return { contacts: contacts.map((c) => ({ id: c.id, name: c.name, status: 'SHAREABLE' })) }; },
    async answerInvite() {},
    async groupMessages(o) {
      const g = groups.find((x) => x.id === o.group);
      return { messages: g?.msgs ?? [], members: [{ name, creator: true, me: true, contact: false }], name: g?.name ?? '', mine: true, dissolved: false };
    },
    async sendGroup(o) {
      const g = groups.find((x) => x.id === o.group);
      g?.msgs.push({ id: String(Math.random()), time: Date.now(), local: true, author: name, authorId: 'me', kind: 'text', text: o.text });
      fire('group');
    },
    async leaveGroup(o) { groups.splice(groups.findIndex((g) => g.id === o.group), 1); fire('groups'); },
    async setOpenGroup() {},
    async deleteMessage(o) { const l = msgs.get(o.id) ?? []; msgs.set(o.id, l.filter((m) => m.id !== o.msg)); fire('sent'); },
    async editMessage(o) { const m = (msgs.get(o.id) ?? []).find((x) => x.id === o.msg); if (m) { m.text = o.text; m.edited = true; } fire('sent'); },
    async groupLink(o) { return { code: 'estoa-grupo:' + btoa(JSON.stringify({ g: o.group })), name: groups.find((g) => g.id === o.group)?.name ?? '' }; },
    async resetGroupLink() {},
    async joinGroup(o) {
      if (!o.code.startsWith('estoa-grupo:')) throw new Error('Esse QR não é de um grupo do Chat Seguro');
      return { state: 'pending', name: 'Família' };
    },
    async debugLog() { return { crash: null, recent: '(navegador)', logcat: '' }; },
    async clearCrash() {},
    async panic() { state = 'no_account'; fire('state'); },
    async setSecure() {},
    async copy(o) { await navigator.clipboard.writeText(o.text); },
    async scan(o) { return { text: o.prompt?.includes('grupo') ? 'estoa-grupo:eyJnIjoiZzEifQ' : 'briar://bbbbdemooutrapessoa4wq3k2l7vjbqd5f6q2h7fxw4nqmyqw' }; },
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
