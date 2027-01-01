import { useInShell, useTabActive } from '../../shellMode';
import { CodeSetup } from './CodeSetup';
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { takeSection } from '../../settingsLink';
import { isDesktop } from '../../platform';
import { readErrors, clearErrors } from '../../components/errorlog';
import { Messages, errMsg, type Contact, type Group, type GroupInvite, type GroupMember, type GroupMsg, type ImageRef, type Mailbox, type Message, type MsgStatus, type Pending, type TorPower } from '../../native/messages';
import { imgCache, loadImage } from './images';
import { WALLS, canPickPhoto, pickPhoto, setWall, useWall, wallProps, type WallTarget } from './wallpaper';
import './messages.css';

/**
 * Etapa 5: Mensagens no protocolo do Briar. Criptografado de ponta a ponta,
 * pelo Tor (ou Wi-Fi local), salvo só no celular. Sem servidor central.
 */

type View =
  | { kind: 'list' }
  | { kind: 'chat'; contact: Contact }
  | { kind: 'group'; group: Group }
  | { kind: 'newGroup' }
  | { kind: 'joinGroup' }
  | { kind: 'add' }
  | { kind: 'mailbox' }
  | { kind: 'more' };

/** Caixa postal (Briar Mailbox) escondida por enquanto, a pedido dele. O código continua aqui. */
const SHOW_MAILBOX = false;

const PENDING_TEXT: Record<Pending['state'], string> = {
  WAITING_FOR_CONNECTION: 'Esperando a pessoa adicionar o seu link',
  OFFLINE: 'A pessoa está desligada',
  CONNECTING: 'Conectando…',
  ADDING_CONTACT: 'Adicionando…',
  FAILED: 'Não deu certo. Remova e tente de novo',
};

const INVITE_TEXT: Record<NonNullable<Pending['invite']>, string> = {
  sending: 'Mandando seus dados para a outra pessoa pelo Tor…',
  sent: 'A outra pessoa recebeu seus dados ✓ Conectando…',
  old: 'O QR já tinha sido usado ou venceu. Peça um novo',
  failed: 'Seus dados não chegaram. Peça para a outra pessoa ler o seu QR',
};

function torText(s?: string, reasons?: number) {
  if (s === 'ACTIVE') return 'Tor conectado';
  if (s === 'ENABLING') return 'Tor ligando…';
  if (s === 'INACTIVE') return 'Tor sem internet';
  if (s === 'DISABLED' && reasons && reasons & 2) return 'Tor em pausa: fora da tomada';
  if (s === 'DISABLED' && reasons && reasons & 4) return 'Tor em pausa: sem Wi-Fi';
  if (s === 'DISABLED') return 'Tor desligado';
  return 'Tor…';
}

function when(t: number) {
  if (!t) return '';
  const d = new Date(t);
  const now = new Date();
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function MessagesScreen({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<MsgStatus | null>(null);
  const [view, setView] = useState<View>(() => (takeSection('messages') ? { kind: 'more' } : { kind: 'list' }));
  // Conversas trancadas abertas com a senha: valem até sair do Chat Seguro (ou tocar em Trancar de novo)
  const [lockedOpen, setLockedOpen] = useState(false);
  const inShell = useInShell();
  // Trancadas à mostra: escondem de novo ao sair do Chat, trocar de aba ou o Estoa sair da tela
  const active = useTabActive();
  const openLocked = (v: boolean) => {
    setLockedOpen(v);
    if (!v) Messages.hideLocked?.().catch(() => {});
  };
  useEffect(() => {
    if (!active) openLocked(false);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onVis = () => document.hidden && openLocked(false);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      Messages.hideLocked?.().catch(() => {});
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [tick, setTick] = useState(0);
  const [crashed, setCrashed] = useState(false);
  useEffect(() => {
    // Sem print e sem miniatura da conversa nos apps recentes
    Messages.setSecure({ on: true }).catch(() => {});
    return () => { Messages.setSecure({ on: false }).catch(() => {}); };
  }, []);
  useEffect(() => {
    Messages.debugLog({ logcat: false }).then((r) => setCrashed(!!r.crash || readErrors().length > 0)).catch(() => {});
  }, []);

  const refresh = useCallback(() => {
    Messages.status().then(setStatus).catch((e) => setStatus({ state: 'error', error: errMsg(e) }));
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    refresh();
    // Eventos do Briar chegam em rajadas: junta numa atualização só
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        refresh();
      }, 400);
    };
    const h = Messages.addListener('changed', soon);
    // Garantia: com a tela aberta, atualiza sozinha a cada 4 s mesmo sem evento
    const poll = setInterval(refresh, 4000);
    // Voltar do Android: fecha a tela interna antes de sair do módulo
    const onBack = (e: Event) => {
      setView((v) => {
        if (v.kind !== 'list') {
          e.preventDefault();
          return { kind: 'list' };
        }
        return v;
      });
    };
    window.addEventListener('estoaback', onBack);
    return () => {
      h.then((x) => x.remove());
      clearInterval(poll);
      if (timer) clearTimeout(timer);
      window.removeEventListener('estoaback', onBack);
    };
  }, [refresh]);

  useEffect(() => {
    if (view.kind !== 'chat') Messages.setOpen({ id: -1 }).catch(() => {});
    if (view.kind !== 'group') Messages.setOpenGroup({ group: null }).catch(() => {});
  }, [view]);

  const back = () => (view.kind === 'list' ? onClose() : setView({ kind: 'list' }));
  const title =
    view.kind === 'chat' ? view.contact.name : view.kind === 'add' ? 'Adicionar contato' : view.kind === 'newGroup' ? 'Novo grupo' : view.kind === 'joinGroup' ? 'Entrar em grupo' : view.kind === 'mailbox' ? 'Caixa postal' : view.kind === 'more' ? 'Configurações' : inShell ? 'Chat' : 'Chat Seguro';

  if (status?.state === 'running' && view.kind === 'chat')
    return (
      <div className="panel msg chat-panel">
        <Chat contact={view.contact} tick={tick} onBack={back} />
      </div>
    );
  if (status?.state === 'running' && view.kind === 'group')
    return (
      <div className="panel msg chat-panel">
        <GroupChat group={view.group} tick={tick} onBack={back} />
      </div>
    );

  return (
    <div className="panel msg">
      <div className="panel-head">
        <div className="panel-title">{title}</div>
        <button className="text-btn" data-nav onClick={back}>
          {view.kind === 'list' ? 'Fechar' : 'Voltar'}
        </button>
      </div>
      {crashed && view.kind === 'list' && (
        <button className="msg-banner" data-nav onClick={() => { setCrashed(false); setView({ kind: 'more' }); }}>
          Teve um erro antes. Toque para ver o registro e copiar.
        </button>
      )}
      {!status ? (
        <div className="msg-center">Carregando…</div>
      ) : status.state === 'no_account' ? (
        <CreateAccount onDone={refresh} />
      ) : status.state === 'locked' ? (
        <SignIn onDone={refresh} />
      ) : status.state === 'starting' ? (
        <div className="msg-center">
          <div className="msg-spin" />
          <p>Abrindo o banco criptografado e ligando o Tor…</p>
          <p className="msg-dim">Na primeira vez o Tor pode levar alguns minutos.</p>
        </div>
      ) : status.state === 'error' ? (
        <div className="msg-center">
          <p>{status.error}</p>
          <button className="msg-btn" data-nav onClick={() => Messages.shutdown()}>
            Reiniciar o Estoa
          </button>
          <button className="msg-btn ghost msg-gap" data-nav onClick={() => Messages.openBriar().catch(() => {})}>
            Abrir o app Briar
          </button>
        </div>
      ) : view.kind === 'chat' ? (
        <Chat contact={view.contact} tick={tick} onBack={back} />
      ) : view.kind === 'add' ? (
        <AddContact onDone={() => setView({ kind: 'list' })} />
      ) : view.kind === 'joinGroup' ? (
        <JoinGroup onDone={() => setView({ kind: 'list' })} />
      ) : view.kind === 'newGroup' ? (
        <NewGroup onDone={(g) => setView(g ? { kind: 'group', group: g } : { kind: 'list' })} onJoin={() => setView({ kind: 'joinGroup' })} />
      ) : view.kind === 'mailbox' ? (
        <MailboxView tick={tick} />
      ) : view.kind === 'more' ? (
        <More />
      ) : (
        <ContactList lockedOpen={lockedOpen} onLockedOpen={openLocked} status={status} tick={tick} onOpen={(c) => setView({ kind: 'chat', contact: c })} onGroup={(g) => setView({ kind: 'group', group: g })} onNewGroup={() => setView({ kind: 'newGroup' })} onAdd={() => setView({ kind: 'add' })} onMailbox={() => setView({ kind: 'mailbox' })} onMore={() => setView({ kind: 'more' })} />
      )}
    </div>
  );
}

/** Regra dele: 6 ou mais, com 2 números, 2 letras e 2 caracteres especiais. */
export function passwordProblem(pw: string): string {
  const chars = [...pw];
  if (chars.length < 6) return 'A senha precisa de 6 caracteres ou mais';
  const d = chars.filter((c) => /\p{Nd}/u.test(c)).length;
  const l = chars.filter((c) => /\p{L}/u.test(c)).length;
  const s = chars.filter((c) => !/[\p{Nd}\p{L}\s\p{Cc}]/u.test(c)).length;
  if (d < 2 || l < 2 || s < 2) return 'A senha precisa de pelo menos 2 números, 2 letras e 2 caracteres especiais (como ! @ # $)';
  return '';
}

export function CreateAccount({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setErr('');
    if (!name.trim()) return setErr('Escreva um nome');
    const bad = passwordProblem(pw);
    if (bad) return setErr(bad);
    if (pw !== pw2) return setErr('As senhas não batem');
    setBusy(true);
    try {
      await Messages.createAccount({ name: name.trim(), password: pw });
      Messages.askNotifications().catch(() => {});
      onDone();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="msg-form">
      <p className="msg-dim">
        Seu perfil fica só neste {isDesktop ? 'PC' : 'celular'}. Não tem conta em servidor, nem número de telefone. As mensagens vão
        criptografadas pelo Tor, igual ao Briar.
      </p>
      <input className="search" data-nav placeholder="Seu nome (os contatos veem)" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
      <input className="search" data-nav type="password" placeholder="Senha do Estoa (2 números, 2 letras, 2 símbolos)" value={pw} onChange={(e) => setPw(e.target.value)} />
      <input className="search" data-nav type="password" placeholder="Repita a senha" value={pw2} onChange={(e) => setPw2(e.target.value)} />
      <p className="msg-warn">
        {isDesktop
          ? 'Essa senha abre o Bunker inteiro e é pedida de novo a cada 24 h e quando o Estoa reabre. Se esquecer, não tem como recuperar. Desinstalar o Estoa apaga o Chat Seguro deste PC.'
          : 'Essa senha abre o Bunker inteiro e é pedida de novo a cada 24 h e quando o celular reinicia. Se esquecer, não tem como recuperar. Nada sai deste celular: se ele quebrar ou o Estoa for desinstalado, tudo se perde.'}
      </p>
      {err && <p className="msg-err">{err}</p>}
      <button className="msg-btn" data-nav disabled={busy} onClick={go}>
        {busy ? 'Criando…' : 'Criar perfil'}
      </button>
    </div>
  );
}

// O aviso de senha errada sobrevive à tela "Abrindo…" que aparece durante a tentativa
let lastSignInErr = '';

export function SignIn({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErrState] = useState(lastSignInErr);
  const setErr = (m: string) => { lastSignInErr = m; setErrState(m); };
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      await Messages.signIn({ password: pw });
      onDone();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="msg-form">
      <p className="msg-dim">O Bunker está trancado. Digite a senha do Estoa.</p>
      <input className="search" data-nav autoFocus type="password" placeholder="Senha" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
      {err && <p className="msg-err">{err}</p>}
      <button className="msg-btn" data-nav disabled={busy || !pw} onClick={go}>
        {busy ? 'Abrindo…' : 'Entrar'}
      </button>
    </div>
  );
}

function ContactList(p: { lockedOpen: boolean; onLockedOpen: (v: boolean) => void; status: MsgStatus; tick: number; onOpen: (c: Contact) => void; onGroup: (g: Group) => void; onNewGroup: () => void; onAdd: () => void; onMailbox: () => void; onMore: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [invites, setInvites] = useState<GroupInvite[]>([]);
  const [gErr, setGErr] = useState('');
  const [held, setHeld] = useState<Contact | null>(null);
  const [heldGroup, setHeldGroup] = useState<Group | null>(null);
  const canLock = !!Messages.lockChat && !!Messages.lockCode;
  // Busca de conversas. O código secreto digitado aqui mostra as trancadas (nenhum botão as denuncia).
  const [q, setQ] = useState('');
  const [needCode, setNeedCode] = useState<{ key: string } | null>(null);
  const lockedCount = contacts.filter((c) => c.locked).length + groups.filter((g) => g.locked).length;
  const match = (name: string) => !q.trim() || name.toLocaleLowerCase('pt-BR').includes(q.trim().toLocaleLowerCase('pt-BR'));
  // Com as trancadas à mostra, só elas; fora, só as outras
  const shownContacts = contacts.filter((c) => !!c.locked === p.lockedOpen && match(c.name));
  const shownGroups = groups.filter((g) => !!g.locked === p.lockedOpen && match(g.name));
  const reload = () => {
    Messages.contacts().then((r) => { setContacts(r.contacts); setPending(r.pending); }).catch(() => {});
    Messages.groups().then((r) => { setGroups(r.groups); setInvites(r.invitations); }).catch(() => {});
  };
  useEffect(() => {
    const code = q.trim();
    if (p.lockedOpen || code.length < 4 || !Messages.revealLocked) return;
    const t = setTimeout(() => {
      Messages.revealLocked!({ code })
        .then((r) => {
          if (!r.ok) return; // código errado: a busca só não acha
          setQ('');
          p.onLockedOpen(true);
          reload();
        })
        .catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [q, p.lockedOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const askLock = async (key: string, on: boolean) => {
    // Primeira vez: cria o código secreto antes de trancar
    if (on && !(await Messages.lockCode!().catch(() => ({ has: false }))).has) return setNeedCode({ key });
    return setLock(key, on);
  };
  const setLock = async (key: string, on: boolean) => {
    try {
      await Messages.lockChat!({ key, on });
      if (key.startsWith('c:')) setContacts((l) => l.map((c) => (key === 'c:' + c.id ? { ...c, locked: on } : c)));
      else setGroups((l) => l.map((g) => (key === 'g:' + g.id ? { ...g, locked: on } : g)));
    } catch (e) {
      setGErr(errMsg(e));
    }
  };
  useEffect(() => {
    let live = true;
    Messages.groups().then((r) => { if (live) { setGroups(r.groups); setInvites(r.invitations); } }).catch(() => {});
    return () => { live = false; };
  }, [p.tick]);
  const answer = async (i: GroupInvite, accept: boolean) => {
    setGErr('');
    try {
      await Messages.answerInvite({ contactId: i.contactId, group: i.group, accept });
      setInvites((l) => l.filter((x) => x.group !== i.group));
    } catch (e) {
      setGErr(errMsg(e));
    }
  };
  useEffect(() => {
    let live = true;
    Messages.contacts().then((r) => {
      if (!live) return;
      setContacts(r.contacts);
      setPending(r.pending);
      // Pedido dos Mapas: "Abrir conversa"
      const want = sessionStorage.getItem('estoa.messages.open');
      if (want) {
        sessionStorage.removeItem('estoa.messages.open');
        const c = r.contacts.find((x) => String(x.id) === want);
        if (c) p.onOpen(c);
      }
    }).catch(() => {});
    return () => { live = false; };
  }, [p.tick]);
  return (
    <div className="msg-body">
      <div className="msg-top">
        <div className="msg-net">
          <span className={'msg-dot' + (p.status.tor === 'ACTIVE' ? ' on' : '')} /> {torText(p.status.tor, p.status.torReasons)}
          {p.status.wifi === 'ACTIVE' && <span className="msg-dim"> · Wi-Fi local</span>}
        </div>
        <div className="msg-icons">
          <button className="msg-icon" data-nav aria-label="Adicionar contato" title="Adicionar contato" onClick={p.onAdd}>
            💬<span className="msg-plus">+</span>
          </button>
          <button className="msg-icon" data-nav aria-label="Novo grupo" title="Novo grupo" onClick={p.onNewGroup}>
            👥<span className="msg-plus">+</span>
          </button>
          {contacts.some((c) => c.loc && !c.locked) && (
            <button className="msg-icon" data-nav aria-label="Ver todos no mapa" title={`Ver todos no mapa (${contacts.filter((c) => c.loc && !c.locked).length})`} onClick={openAllOnMap}>
              🗺️
            </button>
          )}
          {SHOW_MAILBOX && <button className="msg-icon" data-nav aria-label="Caixa postal" title="Caixa postal" onClick={p.onMailbox}>📮</button>}
          <button className="msg-icon" data-nav aria-label="Configurações" title="Configurações" onClick={p.onMore}>⚙️</button>
        </div>
      </div>
      {p.lockedOpen ? (
        <div className="msg-locked-head">
          <span>🔒 Conversas trancadas</span>
          <button className="text-btn" data-nav onClick={() => p.onLockedOpen(false)}>Trancar e voltar</button>
        </div>
      ) : (
        <input className="search msg-search" data-nav placeholder="Buscar conversa" value={q} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} onChange={(e) => setQ(e.target.value)} />
      )}
      {needCode && (
        <CodeSetup
          onDone={() => { const k = needCode.key; setNeedCode(null); setLock(k, true); }}
          onClose={() => setNeedCode(null)}
        />
      )}
      {p.lockedOpen && lockedCount === 0 && <p className="msg-center msg-dim">Nenhuma conversa trancada. Segure uma conversa e toque em Trancar conversa.</p>}
      {!p.lockedOpen && q.trim() && shownContacts.length === 0 && shownGroups.length === 0 && <p className="msg-center msg-dim">Nenhuma conversa encontrada.</p>}
      {!p.lockedOpen && contacts.length === 0 && pending.length === 0 && (
        <p className="msg-center msg-dim">Nenhum contato ainda. Toque em 💬+: um mostra o QR e o outro lê.</p>
      )}
      {!p.lockedOpen && invites.length > 0 && <div className="msg-section">Convites de grupo</div>}
      {gErr && <p className="msg-err">{gErr}</p>}
      {!p.lockedOpen && invites.map((i) => (
        <div key={i.group} className="msg-row static">
          <Avatar name={i.name} cls="list" />
          <span className="msg-row-name">
            {i.name}
            <span className="msg-dim msg-small">{i.from} convidou você</span>
          </span>
          <button className="text-btn" data-nav onClick={() => answer(i, false)}>Recusar</button>
          <button className="msg-btn small" data-nav onClick={() => answer(i, true)}>Entrar</button>
        </div>
      ))}
      {shownGroups.length > 0 && <div className="msg-section">Grupos</div>}
      {shownGroups.map((g) => (
        <GroupRow key={g.id} onOpen={() => p.onGroup(g)} onLong={() => canLock && setHeldGroup(g)}>
          <Avatar name={g.name} cls="list group" />
          <span className="msg-row-name">
            {g.name}
            <span className="msg-dim msg-small">{g.dissolved ? 'Encerrado por quem criou' : g.mine ? 'Você criou' : 'Criado por ' + g.creator}</span>
          </span>
          {g.unread > 0 && <span className="msg-badge">{g.unread}</span>}
          <span className="msg-dim">{when(g.last)}</span>
          <span className="msg-chev">›</span>
        </GroupRow>
      ))}
      {shownContacts.length > 0 && <div className="msg-section">Conversas</div>}
      {shownContacts.map((c) => (
        <ContactRow key={c.id} c={c} onOpen={() => p.onOpen(c)} onLong={() => setHeld(c)} />
      ))}
      {held && (
        <ActionSheet
          title={held.name}
          note={`Apaga só neste ${isDesktop ? 'PC' : 'celular'}. No aparelho de ${held.name} tudo continua como está.`}
          onClose={() => setHeld(null)}
          options={[
            ...(canLock
              ? [{ label: held.locked ? 'Destrancar conversa' : 'Trancar conversa', run: () => askLock('c:' + held.id, !held.locked) }]
              : []),
            {
              label: 'Apagar mensagens',
              confirm: `Apagar todas as mensagens com ${held.name}? O contato continua.`,
              run: async () => {
                try {
                  const r = await Messages.clearChat({ id: held.id });
                  imgCache.clear();
                  if (!r.all) setGErr('Algumas mensagens não puderam ser apagadas (convites em andamento).');
                } catch (e) {
                  setGErr(errMsg(e));
                }
              },
            },
            {
              label: 'Remover contato',
              danger: true,
              confirm: `Remover ${held.name} e apagar a conversa? Para falar de novo, vocês precisam trocar o QR outra vez.`,
              confirmLabel: 'Remover',
              run: async () => {
                try {
                  await Messages.removeContact({ id: held.id });
                  setContacts((l) => l.filter((x) => x.id !== held.id));
                } catch (e) {
                  setGErr(errMsg(e));
                }
              },
            },
          ]}
        />
      )}
      {heldGroup && (
        <ActionSheet
          title={heldGroup.name}
          onClose={() => setHeldGroup(null)}
          options={[{ label: heldGroup.locked ? 'Destrancar conversa' : 'Trancar conversa', run: () => askLock('g:' + heldGroup.id, !heldGroup.locked) }]}
        />
      )}
      {!p.lockedOpen && pending.length > 0 && <div className="msg-section">Esperando conectar</div>}
      {!p.lockedOpen && pending.map((x) => (
        <div key={x.id} className="msg-row static">
          <span className="msg-row-name">
            {x.alias}
            <span className="msg-dim msg-small">{x.invite && x.state !== 'ADDING_CONTACT' && x.state !== 'FAILED' && (x.invite !== 'sent' || x.state === 'WAITING_FOR_CONNECTION' || x.state === 'OFFLINE') ? INVITE_TEXT[x.invite] : PENDING_TEXT[x.state]}</span>
          </span>
          <button className="text-btn" data-nav onClick={() => Messages.removePending({ id: x.id })}>Remover</button>
        </div>
      ))}
      {pending.length > 0 && (
        <p className="msg-dim msg-small">
          Pelo Tor, a primeira conexão pode levar alguns minutos. Deixe o Chat Seguro ligado nos dois celulares, com internet.
        </p>
      )}
    </div>
  );
}

/** QR do convite único (estoa-convite:…): o link do Briar vai dentro. */
function inviteLink(t: string): string {
  try {
    const j = JSON.parse(atob(t.slice('estoa-convite:'.length).replace(/-/g, '+').replace(/_/g, '/')));
    return typeof j.l === 'string' ? j.l : '';
  } catch {
    return '';
  }
}

function AddContact({ onDone }: { onDone: () => void }) {
  const [mine, setMine] = useState('');
  const [qr, setQr] = useState('');
  const [single, setSingle] = useState(false);
  const [waitTor, setWaitTor] = useState('');
  const [used, setUsed] = useState('');
  const [link, setLink] = useState('');
  const [alias, setAlias] = useState('');
  const [err, setErr] = useState('');
  const [manual, setManual] = useState(false);
  const [copied, setCopied] = useState(false);
  const [groupNote, setGroupNote] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    (async () => {
      try {
        const p = await Messages.profile();
        if (!live) return;
        setMine(p.link);
        try {
          const inv = await Messages.invite();
          if (!live) return;
          setSingle(true);
          setWaitTor('');
          setQr((await Messages.qr({ text: inv.code })).dataUrl);
          // Renova sozinho perto de vencer
          retry = setTimeout(() => setReload((n) => n + 1), Math.max(30_000, inv.until - Date.now() - 50_000));
        } catch (e) {
          if (!live) return;
          // Sem Tor ainda: QR de dois lados, como antes, e tenta de novo
          setSingle(false);
          setWaitTor(errMsg(e));
          setQr((await Messages.qr({ text: p.link })).dataUrl);
          retry = setTimeout(() => setReload((n) => n + 1), 10_000);
        }
      } catch (e) {
        if (live) setErr(errMsg(e));
      }
    })();
    return () => {
      live = false;
      if (retry) clearTimeout(retry);
    };
  }, [reload]);
  useEffect(() => {
    const h = Messages.addListener('changed', (ev) => {
      if (ev.what !== 'invite') return;
      const u = (ev as { used?: string }).used;
      if (u) {
        setUsed(u);
        setReload((n) => n + 1); // o QR usado não serve mais: mostra um novo
      }
    });
    return () => { h.then((x) => x.remove()).catch(() => {}); };
  }, []);
  const take = (raw: string) => {
    const t = raw.trim();
    if (t.startsWith('estoa-convite:')) {
      const l = inviteLink(t);
      if (!l) return setErr('Convite inválido');
      if (l === mine) return setErr('Esse é o seu próprio QR');
      return setLink(t);
    }
    if (!t.toLowerCase().startsWith('briar://')) return setErr('Esse QR não é de um contato do Chat Seguro');
    if (t === mine) return setErr('Esse é o seu próprio QR');
    setLink(t);
  };
  const scan = async () => {
    setErr('');
    try {
      const r = await Messages.scan({ prompt: 'Aponte para o QR do Chat Seguro da outra pessoa' });
      if (!r.text) return;
      const t = r.text.trim();
      if (t.startsWith('estoa-grupo:')) {
        const j = await Messages.joinGroup({ code: t });
        return setGroupNote(joinText(j));
      }
      take(t);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  const copy = async () => {
    try {
      await Messages.copy({ text: mine });
      setCopied(true);
    } catch {
      setErr('Não deu para copiar. Segure o link para selecionar.');
    }
  };
  const paste = async () => {
    try {
      setLink((await navigator.clipboard.readText()).trim());
    } catch {
      /* cola à mão */
    }
  };
  const add = async () => {
    setErr('');
    try {
      await Messages.addContact({ link, alias });
      onDone();
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  const invited = link.startsWith('estoa-convite:');
  // Só mostra o nome quando o link está completo (colado ou lido), não no meio da digitação
  const ready = /^briar:\/\/[a-z2-7]{53}$/i.test(link) || (invited && !!inviteLink(link));
  return (
    <div className="msg-body msg-form">
      <p className="msg-dim">
        {single
          ? `Só um precisa ler. A outra pessoa lê este QR e vocês dois viram contato.`
          : isDesktop
            ? 'Os dois fazem isto: um mostra o QR, o outro lê. Depois trocam.'
            : 'Os dois celulares fazem isto: um mostra o QR, o outro lê. Depois trocam.'}
      </p>
      <div className="msg-section">{single ? 'Seu QR' : '1. Seu QR'}</div>
      <div className="msg-qr">{qr ? <img src={qr} alt="QR do seu convite" /> : <span className="msg-dim">…</span>}</div>
      {single ? (
        <p className="msg-dim msg-small">Vale 15 minutos e serve para uma pessoa. Depois de usado, aparece outro.</p>
      ) : (
        <p className="msg-dim msg-small">
          Peça para a outra pessoa ler este QR no Chat Seguro do Estoa dela.
          {waitTor && ' O QR de uma leitura só aparece quando o Tor conectar.'}
        </p>
      )}
      {used && <p className="msg-ok">{used} leu o seu QR ✓ Vocês viram contato quando os dois conectarem.</p>}
      <div className="msg-section">{single ? 'Ou leia o QR da outra pessoa' : '2. QR da outra pessoa'}</div>
      {!ready ? (
        <button className={single ? 'msg-btn ghost' : 'msg-btn'} data-nav onClick={scan}>Ler o QR da outra pessoa</button>
      ) : (
        <>
          <p className="msg-ok">{manual ? 'Link pronto ✓' : 'QR lido ✓'}</p>
          {invited && <p className="msg-dim msg-small">É um convite único: a outra pessoa não precisa ler o seu.</p>}
          <input className="search" data-nav autoFocus placeholder="Nome para essa pessoa" value={alias} maxLength={50} onChange={(e) => setAlias(e.target.value)} />
          <button className="msg-btn" data-nav disabled={!alias.trim()} onClick={add}>Adicionar</button>
          <button className="text-btn" data-nav onClick={() => setLink('')}>Ler de novo</button>
        </>
      )}
      {groupNote && <p className="msg-ok">{groupNote}</p>}
      {err && <p className="msg-err">{err}</p>}
      <button className="text-btn msg-left" data-nav onClick={() => setManual((m) => !m)}>
        {manual ? 'Esconder' : 'Sem câmera? Trocar o link em texto (também serve para o app Briar)'}
      </button>
      {manual && (
        <>
          <p className="msg-dim msg-small">Pelo texto, os dois precisam colar o link um do outro.</p>
          <div className="msg-link" onClick={copy}>{mine || '…'}</div>
          <button className="msg-btn ghost" data-nav onClick={copy}>{copied ? 'Copiado' : 'Copiar meu link'}</button>
          <div className="msg-inline">
            <input className="search" data-nav placeholder="briar://… da outra pessoa" value={link} onChange={(e) => setLink(e.target.value.trim())} />
            <button className="text-btn" data-nav onClick={paste}>Colar</button>
          </div>
        </>
      )}
    </div>
  );
}

/** PC: tem webcam? (no celular sempre tem câmera) */
function useWebcam() {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!isDesktop) return;
    let live = true;
    import('../../desktop/webcam').then((m) => m.hasWebcam()).then((v) => live && setHas(v)).catch(() => {});
    return () => { live = false; };
  }, []);
  return has;
}

function Chat({ contact, tick, onBack }: { contact: Contact; tick: number; onBack: () => void }) {
  const wall = wallProps(useWall('chat'));
  const webcam = useWebcam();
  const [list, setList] = useState<Message[]>([]);
  const [outbox, setOutbox] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [full, setFull] = useState<string | null>(null);
  const [sendingImg, setSendingImg] = useState(false);
  const sendImage = (from: 'gallery' | 'camera') => {
    setErr('');
    setSendingImg(true);
    const t = text.trim() || undefined;
    const p = from === 'gallery' ? Messages.sendImageFromGallery({ id: contact.id, text: t }) : Messages.sendImageFromCamera({ id: contact.id, text: t });
    p.then((r) => {
      if (!r?.cancelled) setText('');
      load();
    })
      .catch((e) => setErr(errMsg(e)))
      .finally(() => setSendingImg(false));
  };
  const req = useRef(0);
  const load = useCallback(() => {
    const n = ++req.current;
    Messages.messages({ id: contact.id })
      .then((r) => {
        if (n === req.current) setList(r.messages); // ignora resposta velha
      })
      .catch((e) => setErr(errMsg(e)));
  }, [contact.id]);
  useEffect(() => {
    Messages.setOpen({ id: contact.id }).catch(() => {});
  }, [contact.id]);
  useEffect(load, [load, tick]);
  const shown = [...list, ...outbox];
  // Rola só a lista de mensagens (scrollIntoView mexia na página inteira)
  useEffect(() => {
    const b = box.current;
    if (b) b.scrollTop = b.scrollHeight;
  }, [shown.length]);
  // Envia sem esperar: a mensagem aparece na hora e a tela não para
  const send = () => {
    const t = text.trim();
    if (!t) return;
    setErr('');
    if (editing) {
      const m = editing;
      setEditing(null);
      setText('');
      if (t !== m.text)
        Messages.editMessage({ id: contact.id, msg: m.id, text: t }).then(load).catch((e) => { setErr(errMsg(e)); setText(t); });
      return;
    }
    setText('');
    const tmp: Message = { id: 'tmp-' + Date.now() + Math.random(), time: Date.now(), local: true, sent: false, seen: false, kind: 'text', text: t };
    setOutbox((o) => [...o, tmp]);
    Messages.send({ id: contact.id, text: t })
      .then(() => {
        setOutbox((o) => o.filter((m) => m.id !== tmp.id));
        load();
      })
      .catch((e) => {
        setOutbox((o) => o.filter((m) => m.id !== tmp.id));
        setText((cur) => cur || t);
        setErr(errMsg(e));
      });
  };
  const [live, setLive] = useState(contact);
  const [locOpen, setLocOpen] = useState(false);
  const [heldMsg, setHeldMsg] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [clip, setClip] = useState(false);
  useEffect(() => {
    Messages.contacts().then((r) => { const c = r.contacts.find((x) => x.id === contact.id); if (c) setLive(c); }).catch(() => {});
  }, [contact.id, tick]);
  return (
    <div className={'chat ' + wall.className} style={wall.style}>
      <div className="chat-head">
        <button className="chat-back" data-nav aria-label="Voltar" onClick={onBack}>‹</button>
        <Avatar name={live.name} img={live.avatar} />
        <span className="chat-who">
          <span className="chat-name">{live.name}</span>
          <span className={'chat-status' + (live.connected ? ' on' : '')}>{live.connected ? 'conectado' : 'desligado · a mensagem espera'}</span>
        </span>
        <button className={'chat-loc-btn' + (live.sharing || live.loc ? ' on' : '')} data-nav aria-label="Localização" onClick={() => setLocOpen((v) => !v)}>📍</button>
      </div>
      {locOpen && <LocationCard contact={live} onError={setErr} />}
      <div className="chat-body" ref={box}>
        {shown.length === 0 && <p className="chat-empty">Nenhuma mensagem ainda. Mesmo com a pessoa desligada, a mensagem fica guardada e sai quando ela ligar.</p>}
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const next = shown[i + 1];
          const newDay = !prev || dayKey(prev.time) !== dayKey(m.time);
          const lastOfGroup = !next || next.local !== m.local || dayKey(next.time) !== dayKey(m.time) || next.time - m.time > 5 * 60000;
          const onlyImage = !m.text && !!m.images?.length;
          if (m.kind === 'groupInvite' || m.kind === 'groupAnswer')
            return (
              <Fragment key={m.id}>
                {newDay && <div className="chat-day"><span>{dayLabel(m.time)}</span></div>}
                <InviteNote m={m} contact={live} onError={setErr} onDone={load} />
              </Fragment>
            );
          return (
            <Fragment key={m.id}>
              {newDay && <div className="chat-day"><span>{dayLabel(m.time)}</span></div>}
              <div className={'chat-row' + (m.local ? ' me' : '')}>
                <Bubble cls={'chat-bubble' + (m.local ? ' me' : '') + (lastOfGroup ? ' tail' : '') + (onlyImage ? ' pic' : '') + (heldMsg?.id === m.id ? ' held' : '')}
                  onLong={() => { if (!m.id.startsWith('tmp-')) setHeldMsg(m); }}>
                  {m.images?.map((im) => <Img key={im.id} im={im} tick={tick} onOpen={setFull} />)}
                  {m.kind === 'text' ? (m.text ? <span className="chat-text">{m.text}</span> : null) : <i className="chat-other">(item do Briar que o Estoa ainda não mostra)</i>}
                  <span className="chat-meta">
                    {m.edited && <span className="chat-edited">editada</span>}
                    {clock(m.time)}
                    {m.local && <span className={'chat-check' + (m.seen ? ' seen' : '')}>{m.seen ? '✓✓' : m.sent ? '✓' : '🕓'}</span>}
                  </span>
                </Bubble>
              </div>
            </Fragment>
          );
        })}
      </div>
      {heldMsg && (
        <ActionSheet
          title="Mensagem"
          note={heldMsg.local ? 'Para todos: o Estoa da outra pessoa apaga também. Não vale para quem usa o app Briar, e ela pode já ter lido.' : undefined}
          onClose={() => setHeldMsg(null)}
          options={[
            ...(heldMsg.text
              ? [{ label: 'Copiar texto', run: () => { Messages.copy({ text: heldMsg.text ?? '' }).catch(() => setErr('Não deu para copiar.')); } }]
              : []),
            ...(heldMsg.local && heldMsg.text && heldMsg.kind === 'text'
              ? [{ label: 'Editar', run: () => { setEditing(heldMsg); setText(heldMsg.text ?? ''); input.current?.focus(); } }]
              : []),
            {
              label: 'Apagar só para mim',
              danger: true,
              confirm: `Apagar esta mensagem deste ${isDesktop ? 'PC' : 'celular'}?`,
              run: () => Messages.deleteMessage({ id: contact.id, msg: heldMsg.id, all: false }).then(load).catch((e) => setErr(errMsg(e))),
            },
            ...(heldMsg.local
              ? [{
                  label: 'Apagar para todos',
                  danger: true,
                  confirm: `Apagar aqui e no Estoa de ${live.name}?`,
                  run: () => Messages.deleteMessage({ id: contact.id, msg: heldMsg.id, all: true }).then(load).catch((e) => setErr(errMsg(e))),
                }]
              : []),
          ]}
        />
      )}
      {full && (
        <div className="msg-full" onClick={() => setFull(null)}>
          <img src={full} alt="Imagem" />
        </div>
      )}
      <div className="chat-foot">
        {err && <p className="msg-err">{err}</p>}
        {sendingImg && <p className="msg-dim msg-small">Preparando a imagem…</p>}
        {editing && (
          <div className="chat-editing">
            <span>✏️ Editando a mensagem</span>
            <button className="text-btn" data-nav onClick={() => { setEditing(null); setText(''); }}>Cancelar</button>
          </div>
        )}
        {clip && (
          <div className="chat-clip">
            <button className="chat-opt" data-nav onClick={() => { setClip(false); sendImage('gallery'); }}>🖼️ Foto</button>
            {(!isDesktop || webcam) && <button className="chat-opt" data-nav onClick={() => { setClip(false); sendImage('camera'); }}>📷 Câmera</button>}
          </div>
        )}
        <div className="chat-compose">
          <div className="chat-input">
            <textarea ref={input} data-nav rows={1} placeholder="Mensagem" value={text} onKeyDown={(e) => { if (isDesktop && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) send(); } }} onChange={(e) => setText(e.target.value)} />
            {!editing && (
              <button className={'chat-icon' + (clip ? ' on' : '')} data-nav aria-label="Anexar" title="Anexar" disabled={sendingImg} onClick={() => setClip((v) => !v)}>📎</button>
            )}
          </div>
          <button className="chat-send" data-nav aria-label="Enviar" disabled={!text.trim()} onClick={send}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M3 20.5 21 12 3 3.5v6.6L15 12 3 13.9z" /></svg>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Foto de perfil do Briar; sem foto, as iniciais na cor da pessoa. */
function Avatar({ name, img, cls = '', children }: { name: string; img?: ImageRef; cls?: string; children?: ReactNode }) {
  const [url, setUrl] = useState<string | null>(img ? imgCache.get(img.id) ?? null : null);
  useEffect(() => {
    if (!img) { setUrl(null); return; }
    let live = true;
    const hit = imgCache.get(img.id);
    if (hit) { setUrl(hit); return; }
    loadImage(img).then((u) => { if (live && u) setUrl(u); });
    return () => { live = false; };
  }, [img?.id]);
  return (
    <span className={'chat-avatar ' + cls} style={url ? undefined : { background: avatarColor(name) }}>
      {url ? <img className="chat-avatar-img" src={url} alt="" /> : initials(name)}
      {children}
    </span>
  );
}

/** Convite de grupo que aparece dentro da conversa. */
function InviteNote({ m, contact, onError, onDone }: { m: Message; contact: Contact; onError: (s: string) => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  if (m.kind === 'groupAnswer')
    return (
      <div className="chat-note">
        {m.local ? (m.accepted ? 'Você entrou no grupo' : 'Você recusou o convite') : m.accepted ? `${contact.name} entrou no grupo` : `${contact.name} recusou o convite`}
      </div>
    );
  if (m.local) return <div className="chat-note">Você convidou {contact.name} para o grupo “{m.groupName}”</div>;
  const answer = async (accept: boolean) => {
    if (!m.group) return;
    setBusy(true);
    try {
      await Messages.answerInvite({ contactId: contact.id, group: m.group, accept });
      onDone();
    } catch (e) {
      onError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="chat-note card">
      <span>{contact.name} convidou você para o grupo “{m.groupName}”</span>
      {m.answered ? (
        <span className="msg-dim msg-small">Respondido</span>
      ) : (
        <span className="loc-btns">
          <button className="msg-btn ghost small" data-nav disabled={busy} onClick={() => answer(false)}>Recusar</button>
          <button className="msg-btn small" data-nav disabled={busy} onClick={() => answer(true)}>Entrar</button>
        </span>
      )}
    </div>
  );
}

/** Escolhe nome e contatos; quem cria é quem convida (regra do Briar). */
/** Recado para a próxima tela (o grupo abre logo depois de criar). */
let pendingNote = '';
function alertLater(t: string) {
  pendingNote = t;
}
function takeNote() {
  const t = pendingNote;
  pendingNote = '';
  return t;
}

function NewGroup({ onDone, onJoin }: { onDone: (g: Group | null) => void; onJoin: () => void }) {
  const [name, setName] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [pick, setPick] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    Messages.contacts().then((r) => setContacts(r.contacts)).catch(() => {});
  }, []);
  const toggle = (id: number) => setPick((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const create = async () => {
    setErr('');
    setBusy(true);
    try {
      const r = await Messages.createGroup({ name: name.trim(), contacts: pick });
      if (r.inviteError) alertLater(`O grupo foi criado, mas o convite não saiu: ${r.inviteError}. Tente em ⋮ › Convidar contatos.`);
      const g = (await Messages.groups()).groups.find((x) => x.id === r.id);
      onDone(g ?? null);
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };
  return (
    <div className="msg-body msg-form">
      <button className="msg-btn ghost" data-nav onClick={onJoin}>Recebeu um QR ou link de grupo? Entrar em grupo</button>
      <div className="msg-section">Criar um grupo</div>
      <label className="msg-dim msg-small">Nome do grupo</label>
      <input className="search" data-nav maxLength={40} value={name} placeholder="Ex.: Família" onChange={(e) => setName(e.target.value)} />
      <div className="msg-section">Convidar</div>
      {contacts.map((c) => (
        <button key={c.id} className={'msg-row pick' + (pick.includes(c.id) ? ' on' : '')} data-nav onClick={() => toggle(c.id)}>
          <Avatar name={c.name} img={c.avatar} cls="small" />
          <span className="msg-row-name">{c.name}</span>
          <span className="pick-box">{pick.includes(c.id) ? '✓' : ''}</span>
        </button>
      ))}
      <p className="msg-dim msg-small">
        Cada pessoa recebe o convite na conversa e escolhe se entra. Só você, que criou, pode convidar mais gente depois. Grupos levam só texto por enquanto.
      </p>
      {err && <p className="msg-err">{err}</p>}
      <button className="msg-btn" data-nav disabled={busy || !name.trim()} onClick={create}>
        {busy ? 'Criando…' : pick.length ? `Criar e convidar (${pick.length})` : 'Criar grupo'}
      </button>
    </div>
  );
}

function GroupChat({ group, tick, onBack }: { group: Group; tick: number; onBack: () => void }) {
  const wall = wallProps(useWall('chat'));
  const [list, setList] = useState<GroupMsg[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [info, setInfo] = useState({ name: group.name, mine: group.mine, dissolved: group.dissolved });
  const [outbox, setOutbox] = useState<GroupMsg[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState(() => pendingNote);
  useEffect(() => { takeNote(); }, []);
  const [menu, setMenu] = useState<null | 'menu' | 'members' | 'invite' | 'qr' | 'leave'>(null);
  const [qr, setQr] = useState<{ code: string; img: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const openQr = async () => {
    setMenu('qr');
    setCopied(false);
    try {
      const l = await Messages.groupLink({ group: group.id });
      const q = await Messages.qr({ text: l.code });
      setQr({ code: l.code, img: q.dataUrl });
    } catch (e) {
      setErr(errMsg(e));
      setMenu(null);
    }
  };
  const [invitable, setInvitable] = useState<{ id: number; name: string; status: string }[]>([]);
  const [pick, setPick] = useState<number[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const req = useRef(0);
  const load = useCallback(() => {
    const n = ++req.current;
    Messages.groupMessages({ group: group.id })
      .then((r) => {
        if (n !== req.current) return;
        setList(r.messages);
        setMembers(r.members);
        setInfo({ name: r.name, mine: r.mine, dissolved: r.dissolved });
      })
      .catch((e) => setErr(errMsg(e)));
  }, [group.id]);
  useEffect(() => {
    Messages.setOpenGroup({ group: group.id }).catch(() => {});
  }, [group.id]);
  useEffect(load, [load, tick]);
  const shown = [...list, ...outbox];
  useEffect(() => {
    const b = box.current;
    if (b) b.scrollTop = b.scrollHeight;
  }, [shown.length]);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    setErr('');
    setText('');
    const tmp: GroupMsg = { id: 'tmp-' + Date.now() + Math.random(), time: Date.now(), local: true, author: '', authorId: 'me', kind: 'text', text: t };
    setOutbox((o) => [...o, tmp]);
    Messages.sendGroup({ group: group.id, text: t })
      .then(() => {
        setOutbox((o) => o.filter((m) => m.id !== tmp.id));
        load();
      })
      .catch((e) => {
        setOutbox((o) => o.filter((m) => m.id !== tmp.id));
        setText((cur) => cur || t);
        setErr(errMsg(e));
      });
  };
  const openInvite = () => {
    setPick([]);
    setMenu('invite');
    Messages.invitable({ group: group.id }).then((r) => setInvitable(r.contacts)).catch((e) => setErr(errMsg(e)));
  };
  const statusText: Record<string, string> = { SHARING: 'já está no grupo', INVITE_SENT: 'convite enviado', INVITE_RECEIVED: 'convidou você', NOT_SUPPORTED: 'versão sem grupos', ERROR: 'indisponível' };
  return (
    <div className={'chat ' + wall.className} style={wall.style}>
      <div className="chat-head">
        <button className="chat-back" data-nav aria-label="Voltar" onClick={onBack}>‹</button>
        <Avatar name={info.name} cls="group" />
        <span className="chat-who">
          <span className="chat-name">{info.name}</span>
          <span className="chat-status">{info.dissolved ? 'encerrado' : `${members.length} ${members.length === 1 ? 'pessoa' : 'pessoas'}`}</span>
        </span>
        <button className="chat-menu-btn push" data-nav aria-label="Opções do grupo" onClick={() => setMenu((m) => (m ? null : 'menu'))}>⋮</button>
      </div>
      {menu && (
        <div className="loc-card">
          {menu === 'menu' ? (
            <>
              <button className="chat-opt" data-nav onClick={() => setMenu('members')}>Pessoas no grupo</button>
              {info.mine && !info.dissolved && <button className="chat-opt" data-nav onClick={openQr}>Convidar por QR ou link</button>}
              {info.mine && !info.dissolved && <button className="chat-opt" data-nav onClick={openInvite}>Convidar contatos</button>}
              <button className="chat-opt danger" data-nav onClick={() => setMenu('leave')}>{info.mine ? 'Encerrar o grupo' : 'Sair do grupo'}</button>
            </>
          ) : menu === 'members' ? (
            <>
              {members.map((m, i) => (
                <div key={i} className="loc-row">
                  <span className="group-member">
                    <Avatar name={m.name} img={m.avatar} cls="small" /> {m.me ? 'Você' : m.name}
                  </span>
                  <span className="msg-dim msg-small">{m.creator ? 'criou' : m.contact || m.me ? '' : 'não é seu contato'}</span>
                </div>
              ))}
              <button className="msg-btn ghost" data-nav onClick={() => setMenu(null)}>Fechar</button>
            </>
          ) : menu === 'qr' ? (
            <>
              <div className="msg-qr">{qr ? <img src={qr.img} alt="QR do grupo" /> : <span className="msg-dim">…</span>}</div>
              <p className="msg-dim msg-small">
                A pessoa toca em Chat Seguro › 👥+ › Entrar em grupo e lê este QR. Se ela já é seu contato, entra sozinha quando os dois estiverem conectados.
                Se ainda não é, ela vira contato também: leia o QR dela em 💬+ e ela entra em seguida.
              </p>
              <div className="loc-row">
                <button className="msg-btn ghost" data-nav disabled={!qr}
                  onClick={async () => {
                    try {
                      await Messages.copy({ text: qr!.code });
                      setCopied(true);
                    } catch {
                      setErr('Não deu para copiar o link.');
                    }
                  }}>
                  {copied ? 'Link copiado' : 'Copiar link'}
                </button>
                <button className="text-btn" data-nav
                  onClick={async () => {
                    await Messages.resetGroupLink({ group: group.id }).catch(() => {});
                    setQr(null);
                    openQr();
                  }}>
                  Trocar o QR
                </button>
                <button className="msg-btn ghost" data-nav onClick={() => setMenu(null)}>Fechar</button>
              </div>
              <p className="msg-dim msg-small">Trocar o QR invalida o QR e o link antigos.</p>
            </>
          ) : menu === 'invite' ? (
            <>
              {invitable.length === 0 && <p className="msg-dim msg-small">Carregando contatos…</p>}
              {invitable.map((c) => {
                const can = c.status === 'SHAREABLE';
                return (
                  <button key={c.id} className={'msg-row pick' + (pick.includes(c.id) ? ' on' : '')} data-nav disabled={!can}
                    onClick={() => setPick((l) => (l.includes(c.id) ? l.filter((x) => x !== c.id) : [...l, c.id]))}>
                    <span className="msg-row-name">
                      {c.name}
                      {!can && <span className="msg-dim msg-small">{statusText[c.status] ?? c.status}</span>}
                    </span>
                    <span className="pick-box">{pick.includes(c.id) ? '✓' : ''}</span>
                  </button>
                );
              })}
              <div className="loc-row">
                <button className="msg-btn ghost" data-nav onClick={() => setMenu(null)}>Cancelar</button>
                <button className="msg-btn" data-nav disabled={!pick.length}
                  onClick={async () => {
                    setMenu(null);
                    try {
                      await Messages.inviteToGroup({ group: group.id, contacts: pick });
                    } catch (e) {
                      setErr(errMsg(e));
                    }
                  }}>
                  Convidar ({pick.length})
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="chat-confirm">
                {info.mine ? `Encerrar “${info.name}”? O grupo acaba para todo mundo.` : `Sair de “${info.name}”? As mensagens do grupo somem deste ${isDesktop ? 'PC' : 'celular'}.`}
              </p>
              <div className="loc-row">
                <button className="msg-btn ghost" data-nav onClick={() => setMenu(null)}>Cancelar</button>
                <button className="msg-btn danger" data-nav
                  onClick={async () => {
                    setMenu(null);
                    try {
                      await Messages.leaveGroup({ group: group.id });
                      onBack();
                    } catch (e) {
                      setErr(errMsg(e));
                    }
                  }}>
                  {info.mine ? 'Encerrar' : 'Sair'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      <div className="chat-body" ref={box}>
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const next = shown[i + 1];
          const newDay = !prev || dayKey(prev.time) !== dayKey(m.time);
          if (m.kind === 'join')
            return (
              <Fragment key={m.id}>
                {newDay && <div className="chat-day"><span>{dayLabel(m.time)}</span></div>}
                <div className="chat-note">{m.local ? (m.initial ? 'Você criou o grupo' : 'Você entrou no grupo') : m.initial ? `${m.author} criou o grupo` : `${m.author} entrou no grupo`}</div>
              </Fragment>
            );
          const firstOfGroup = !prev || prev.kind !== 'text' || prev.authorId !== m.authorId || newDay;
          const lastOfGroup = !next || next.authorId !== m.authorId || dayKey(next.time) !== dayKey(m.time) || next.time - m.time > 5 * 60000;
          return (
            <Fragment key={m.id}>
              {newDay && <div className="chat-day"><span>{dayLabel(m.time)}</span></div>}
              <div className={'chat-row' + (m.local ? ' me' : '')}>
                <div className={'chat-bubble' + (m.local ? ' me' : '') + (lastOfGroup ? ' tail' : '')}>
                  {!m.local && firstOfGroup && <span className="chat-author" style={{ color: authorColor(m.author) }}>{m.author}</span>}
                  <span className="chat-text">{m.text}</span>
                  <span className="chat-meta">{clock(m.time)}{m.id.startsWith('tmp-') && <span className="chat-check">🕓</span>}</span>
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>
      <div className="chat-foot">
        {err && <p className="msg-err">{err}</p>}
        {info.dissolved ? (
          <p className="msg-dim msg-small">Quem criou encerrou o grupo. Dá para ler, mas não mandar.</p>
        ) : (
          <div className="chat-compose">
            <div className="chat-input">
              <textarea data-nav rows={1} placeholder="Mensagem para o grupo" value={text} onKeyDown={(e) => { if (isDesktop && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) send(); } }} onChange={(e) => setText(e.target.value)} />
            </div>
            <button className="chat-send" data-nav aria-label="Enviar" disabled={!text.trim()} onClick={send}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M3 20.5 21 12 3 3.5v6.6L15 12 3 13.9z" /></svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function joinText(j: { state: 'sent' | 'pending'; name: string }) {
  return j.state === 'sent'
    ? `Pedido para entrar em “${j.name}” enviado. Você entra sozinho quando quem criou estiver conectado.`
    : `Falta um passo para “${j.name}”: quem criou o grupo precisa ler o seu QR em Chat Seguro › 💬+. Depois você entra sozinho.`;
}

/** Entrar em grupo pelo QR ou link, igual a adicionar contato. */
function JoinGroup({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<{ state: 'sent' | 'pending'; name: string } | null>(null);
  const [qr, setQr] = useState('');
  const join = async (c: string) => {
    setErr('');
    setBusy(true);
    try {
      const r = await Messages.joinGroup({ code: c.trim() });
      setRes(r);
      if (r.state === 'pending') {
        const p = await Messages.profile();
        setQr((await Messages.qr({ text: p.link })).dataUrl);
      }
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const scan = async () => {
    setErr('');
    try {
      const r = await Messages.scan({ prompt: 'Aponte para o QR do grupo' });
      if (r.text) join(r.text);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  const paste = async () => {
    try {
      setCode((await navigator.clipboard.readText()).trim());
    } catch {
      /* cola à mão */
    }
  };
  if (res)
    return (
      <div className="msg-body msg-form">
        <p className="msg-ok">{joinText(res)}</p>
        {res.state === 'pending' && (
          <>
            <div className="msg-section">Seu QR</div>
            <div className="msg-qr">{qr ? <img src={qr} alt="Seu QR" /> : <span className="msg-dim">…</span>}</div>
            <p className="msg-dim msg-small">Mostre este QR para quem criou o grupo. Pelo Tor a primeira conexão pode levar alguns minutos.</p>
          </>
        )}
        <button className="msg-btn" data-nav onClick={onDone}>Pronto</button>
      </div>
    );
  return (
    <div className="msg-body msg-form">
      <p className="msg-dim">Peça para quem criou o grupo abrir o grupo › ⋮ › Convidar por QR ou link.</p>
      <button className="msg-btn" data-nav disabled={busy} onClick={scan}>Ler o QR do grupo</button>
      <div className="msg-section">Ou cole o link</div>
      <div className="msg-inline">
        <input className="search" data-nav placeholder="estoa-grupo:…" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="text-btn" data-nav onClick={paste}>Colar</button>
      </div>
      <button className="msg-btn ghost" data-nav disabled={busy || !code.trim()} onClick={() => join(code)}>Entrar</button>
      {err && <p className="msg-err">{err}</p>}
    </div>
  );
}

/** Toque longo (meio segundo) sem disparar o toque normal depois. */
function useLongPress(onLong: () => void, onTap?: () => void) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  // Já abriu neste toque (o Android manda também o contextmenu depois do tempo)
  const pressFired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const clear = () => {
    if (t.current) clearTimeout(t.current);
    t.current = null;
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false;
      pressFired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      clear();
      t.current = setTimeout(() => {
        fired.current = true;
        pressFired.current = true;
        navigator.vibrate?.(20);
        onLong();
      }, 500);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s0 = start.current;
      if (s0 && Math.hypot(e.clientX - s0.x, e.clientY - s0.y) > 10) clear();
    },
    onPointerUp: () => {
      clear();
      pressFired.current = false;
    },
    onPointerCancel: () => {
      clear();
      pressFired.current = false;
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      clear();
      if (pressFired.current) return;
      pressFired.current = true;
      fired.current = true;
      onLong();
    },
    onClick: () => {
      if (fired.current) {
        fired.current = false;
        return;
      }
      onTap?.();
    },
  };
}

interface SheetOpt {
  label: string;
  danger?: boolean;
  /** Pergunta antes de fazer */
  confirm?: string;
  confirmLabel?: string;
  run: () => void | Promise<void>;
}

/** Menu que sobe de baixo, com confirmação para o que apaga. */
function ActionSheet({ title, note, options, onClose }: { title: string; note?: string; options: SheetOpt[]; onClose: () => void }) {
  const [ask, setAsk] = useState<SheetOpt | null>(null);
  return (
    <div className="msg-sheet-bg" onClick={onClose}>
      <div className="msg-sheet" onClick={(e) => e.stopPropagation()}>
        {ask ? (
          <>
            <p className="chat-confirm">{ask.confirm}</p>
            {note && <p className="msg-dim msg-small">{note}</p>}
            <div className="loc-row">
              <button className="msg-btn ghost" data-nav onClick={onClose}>Cancelar</button>
              <button className="msg-btn danger" data-nav onClick={() => { onClose(); ask.run(); }}>{ask.confirmLabel ?? 'Apagar'}</button>
            </div>
          </>
        ) : (
          <>
            <div className="msg-sheet-title">{title}</div>
            {options.map((o) => (
              <button key={o.label} className={'chat-opt' + (o.danger ? ' danger' : '')} data-nav
                onClick={() => (o.confirm ? setAsk(o) : (onClose(), o.run()))}>
                {o.label}
              </button>
            ))}
            <button className="chat-opt" data-nav onClick={onClose}>Cancelar</button>
          </>
        )}
      </div>
    </div>
  );
}

function ContactRow({ c, onOpen, onLong }: { c: Contact; onOpen: () => void; onLong: () => void }) {
  const lp = useLongPress(onLong, onOpen);
  return (
    <button className="msg-row" data-nav {...lp}>
      <Avatar name={c.name} img={c.avatar} cls="list">
        <span className={'msg-dot avatar-dot' + (c.connected ? ' on' : '')} />
      </Avatar>
      <span className="msg-row-name">
        {c.name}
        <span className="msg-dim msg-small">
          {c.connected ? 'Conectado agora' : 'Desligado · as mensagens ficam guardadas'}
          {c.loc ? ' · 📍 compartilha com você' : ''}
          {c.sharing ? ' · você compartilha' : ''}
        </span>
      </span>
      {c.unread > 0 && <span className="msg-badge">{c.unread}</span>}
      <span className="msg-dim">{when(c.last)}</span>
      <span className="msg-chev">›</span>
    </button>
  );
}

function GroupRow({ onOpen, onLong, children }: { onOpen: () => void; onLong: () => void; children: ReactNode }) {
  const lp = useLongPress(onLong, onOpen);
  return <button className="msg-row" data-nav {...lp}>{children}</button>;
}

/** Balão que abre opções ao segurar. */
function Bubble({ cls, onLong, children }: { cls: string; onLong: () => void; children: ReactNode }) {
  const lp = useLongPress(onLong);
  return <div className={cls} {...lp}>{children}</div>;
}

function authorColor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 70% 70%)`;
}


const DAY = 86400000;
function dayKey(t: number) {
  const d = new Date(t);
  return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
}
function dayLabel(t: number) {
  const k = dayKey(t);
  if (k === dayKey(Date.now())) return 'Hoje';
  if (k === dayKey(Date.now() - DAY)) return 'Ontem';
  return new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
function clock(t: number) {
  return new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
function initials(name: string) {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
function avatarColor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 38%)`;
}

function MailboxView({ tick }: { tick: number }) {
  const [mb, setMb] = useState<Mailbox | null>(null);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    Messages.mailbox().then(setMb).catch((e) => setMsg(errMsg(e)));
  }, [tick]);
  useEffect(() => {
    const h = Messages.addListener('changed', (ev) => {
      if (ev.what !== 'mailboxPairing') return;
      const t: Record<string, string> = {
        QrCodeReceived: 'Link recebido…',
        Pairing: 'Pareando pelo Tor…',
        Paired: 'Pareado!',
        InvalidQrCode: 'Link inválido',
        MailboxAlreadyPaired: 'Essa caixa postal já tem dono. Apague os dados do Briar Mailbox e tente de novo.',
        ConnectionError: 'Sem conexão com a caixa postal. Ela está ligada e com internet?',
        UnexpectedError: 'Erro inesperado',
      };
      setMsg(t[ev.state ?? ''] ?? ev.state ?? '');
    });
    return () => void h.then((x) => x.remove());
  }, []);
  if (!mb) return <div className="msg-center">{msg || 'Carregando…'}</div>;
  if (mb.paired)
    return (
      <div className="msg-body msg-form">
        <p>Caixa postal pareada.</p>
        <p className="msg-dim">
          Último contato: {mb.lastSuccess ? new Date(mb.lastSuccess).toLocaleString('pt-BR') : 'ainda não'}
          {mb.problem ? ' · com problema' : ''}
        </p>
        <button className="msg-btn ghost" data-nav onClick={() => Messages.unpairMailbox().then(() => Messages.mailbox().then(setMb))}>Desparear</button>
      </div>
    );
  return (
    <div className="msg-body msg-form">
      <p className="msg-dim">
        A caixa postal guarda as mensagens quando você ou seus contatos estão desligados. Use o app Briar Mailbox (F-Droid ou
        Google Play) no Note 11 em casa, ligado na tomada e no Wi-Fi.
      </p>
      <ol className="msg-steps">
        <li>No Note 11, instale e abra o Briar Mailbox.</li>
        <li>Quando ele mostrar o código QR, leia com o botão abaixo.</li>
      </ol>
      <button
        className="msg-btn"
        data-nav
        onClick={async () => {
          try {
            const r = await Messages.scan({ prompt: 'Aponte para o QR do Briar Mailbox' });
            if (!r.text) return;
            await Messages.pairMailbox({ text: r.text });
            setMsg('Pareando…');
          } catch (e) {
            setMsg(errMsg(e));
          }
        }}
      >
        Ler o QR da caixa postal
      </button>
      <p className="msg-dim msg-small">Ou cole o link em texto (briar-mailbox://…), se o Mailbox mostrar:</p>
      <input className="search" data-nav placeholder="briar-mailbox://…" value={text} onChange={(e) => setText(e.target.value)} />
      {msg && <p className="msg-err">{msg}</p>}
      <button className="msg-btn ghost" data-nav disabled={!text.trim()} onClick={() => Messages.pairMailbox({ text }).then(() => setMsg('Pareando…')).catch((e) => setMsg(errMsg(e)))}>
        Parear com o link
      </button>
    </div>
  );
}

function More() {
  const webcam = useWebcam();
  const [battery, setBattery] = useState<boolean | null>(null);
  const [me, setMe] = useState('');
  const [avatar, setAvatar] = useState<ImageRef | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    Messages.batteryInfo().then((b) => setBattery(b.ignoring)).catch(() => {});
    Messages.profile().then((p) => { setMe(p.name); setAvatar(p.avatar); }).catch(() => {});
  }, []);
  const pickPhoto = (from: 'gallery' | 'camera') => {
    setErr('');
    setBusy(true);
    const p = from === 'gallery' ? Messages.sendImageFromGallery({ id: -1, avatar: true }) : Messages.sendImageFromCamera({ id: -1, avatar: true });
    p.then((r) => { if (r?.avatar) setAvatar(r.avatar); })
      .catch((e) => setErr(errMsg(e)))
      .finally(() => setBusy(false));
  };
  return (
    <div className="msg-body msg-form">
      <div className="msg-section">Perfil</div>
      <div className="profile-row">
        <Avatar name={me || '?'} img={avatar} cls="big" />
        <span className="msg-row-name">
          {me}
          <span className="msg-dim msg-small">A foto vai para todos os seus contatos pelo Briar.</span>
        </span>
      </div>
      <div className="msg-actions">
        <button className="msg-btn ghost" data-nav disabled={busy} onClick={() => pickPhoto('gallery')}>{avatar ? 'Trocar foto' : 'Escolher foto'}</button>
        {(!isDesktop || webcam) && <button className="msg-btn ghost" data-nav disabled={busy} onClick={() => pickPhoto('camera')}>Tirar foto</button>}
      </div>
      {busy && <p className="msg-dim msg-small">Preparando a foto…</p>}
      {err && <p className="msg-err">{err}</p>}
      <WallPicker />
      {!isDesktop && <div className="msg-section">Segundo plano</div>}
      {isDesktop ? null : battery ? (
        <p className="msg-dim">O Android não vai pausar as mensagens. ✓</p>
      ) : (
        <>
          <p className="msg-dim">Para receber com a tela desligada, deixe o Estoa fora da economia de bateria.</p>
          <button className="msg-btn ghost" data-nav onClick={() => Messages.askBattery()}>Não economizar bateria</button>
        </>
      )}
      {!isDesktop && <TorPowerSection />}
      {isDesktop && <TpmSection />}
      <LogSection />
      <div className="msg-section">Trancar</div>
      <p className="msg-dim">{isDesktop ? 'Desliga o Tor e tranca o Bunker. Para abrir de novo, digite a senha.' : 'Desliga o Tor e tranca as mensagens. O Estoa reinicia e pede a senha na próxima vez.'}</p>
      <button className="msg-btn ghost" data-nav onClick={() => Messages.shutdown()}>Desligar e trancar</button>
      <p className="msg-dim">O botão de pânico fica na tela inicial.</p>
    </div>
  );
}

/**
 * Bateria: com o Tor ligado o celular não dorme. As duas opções são as mesmas
 * do app Briar. O Wi-Fi local continua valendo com o Tor em pausa.
 */
function TorPowerSection() {
  const [p, setP] = useState<TorPower | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    Messages.torPower().then(setP).catch(() => {});
  }, []);
  if (!p) return null;
  const set = (o: { mobile?: boolean; onlyCharging?: boolean }) => {
    setErr('');
    Messages.setTorPower(o).then(setP).catch((e) => setErr(errMsg(e)));
  };
  return (
    <>
      <div className="msg-section">Bateria</div>
      <p className="msg-dim msg-small">Com o Tor ligado o celular não dorme: é o que mais gasta bateria no Estoa. Com o Tor em pausa, o Wi-Fi local continua e o que mandarem pela internet espera no celular de quem mandou até o Tor voltar.</p>
      <label className="msg-check">
        <input type="checkbox" checked={p.mobile} onChange={(e) => set({ mobile: e.target.checked })} />
        <span>Tor nos dados móveis<span className="msg-dim msg-small"> · desligado: pela internet só no Wi-Fi</span></span>
      </label>
      <label className="msg-check">
        <input type="checkbox" checked={p.onlyCharging} onChange={(e) => set({ onlyCharging: e.target.checked })} />
        <span>Tor só na tomada<span className="msg-dim msg-small"> · bom para o celular que fica em casa carregando</span></span>
      </label>
      {err && <p className="msg-err">{err}</p>}
    </>
  );
}

/** Papel de parede (Chat Seguro ou tela inicial), fica só neste aparelho. */
export function WallPicker({ target = 'chat', title = 'Papel de parede' }: { target?: WallTarget; title?: string }) {
  const wall = useWall(target);
  const [err, setErr] = useState('');
  const foto = async () => {
    setErr('');
    try {
      await pickPhoto(target);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  return (
    <>
      <div className="msg-section">{title}</div>
      <div className="wall-grid">
        {WALLS.map((w) => (
          <button key={w.id} className={'wall-pick wall wall-' + w.id + (wall.id === w.id ? ' on' : '')} data-nav aria-pressed={wall.id === w.id} onClick={() => setWall(w.id, target)}>
            <span className="wall-b them" />
            <span className="wall-b me" />
            <span className="wall-name">{w.name}</span>
          </button>
        ))}
        {canPickPhoto() && (
          <button className={'wall-pick wall-gallery ' + (wall.id === 'foto' ? 'wall wall-foto on' : '')} style={wall.id === 'foto' ? wallProps(wall).style : undefined} data-nav onClick={foto}>
            <span className="wall-plus">{wall.id === 'foto' ? '' : '＋'}</span>
            <span className="wall-name">{wall.id === 'foto' ? 'Sua foto (trocar)' : 'Da galeria'}</span>
          </button>
        )}
      </div>
      {err && <p className="msg-err">{err}</p>}
      <p className="msg-dim msg-small">
        {target === 'chat' ? 'Vale para todas as conversas e grupos. Fica só neste aparelho; a foto sai junto no Pânico.' : 'Fica só neste aparelho. A foto é copiada para o Estoa: apagar da galeria não tira daqui.'}
      </p>
    </>
  );
}

/** PC: chave das Mensagens presa ao TPM (igual ao chip do celular). */
function TpmSection() {
  const [st, setSt] = useState<MsgStatus | null>(null);
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    Messages.status().then(setSt).catch(() => {});
  }, []);
  if (!st?.tpm) return null;
  const enable = async () => {
    setErr('');
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('msg_tpm_enable');
      setAsk(false);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  return (
    <>
      <div className="msg-section">Chip de segurança (TPM)</div>
      {st.tpm === 'on' ? (
        <p className="msg-dim">A chave do Chat Seguro está presa ao TPM deste PC. Copiar o disco para outro computador não abre as conversas, nem com a senha. ✓</p>
      ) : st.tpm === 'available' && st.tpmWanted ? (
        <p className="msg-dim">Pedido. Na próxima vez que você digitar a senha, a chave passa para o TPM.</p>
      ) : st.tpm === 'available' ? (
        ask ? (
          <>
            <p className="msg-warn">Não tem volta. Se trocar a placa-mãe, limpar o TPM ou desligar o Intel PTT na BIOS, o Chat Seguro se perde, mesmo com a senha. O Estoa tranca agora e pede a senha.</p>
            <div className="msg-actions">
              <button className="msg-btn" data-nav onClick={enable}>Prender ao TPM e trancar</button>
              <button className="msg-btn ghost" data-nav onClick={() => setAsk(false)}>Cancelar</button>
            </div>
          </>
        ) : (
          <>
            <p className="msg-dim">Este PC tem TPM. Dá para prender a chave do Chat Seguro a ele, como o chip do celular: quem copiar o disco não consegue abrir nem adivinhando a senha em outro computador.</p>
            <button className="msg-btn ghost" data-nav onClick={() => setAsk(true)}>Prender a chave ao TPM</button>
          </>
        )
      ) : st.tpm === 'no_tools' ? (
        <p className="msg-dim">Este PC tem TPM, mas falta um programa. No terminal: sudo apt install tpm2-tools. Depois abra o Estoa de novo.</p>
      ) : st.tpm === 'no_access' ? (
        <p className="msg-dim">Este PC tem TPM, mas seu usuário não tem acesso. No terminal: sudo usermod -aG tss $USER. Depois saia e entre de novo no Linux.</p>
      ) : (
        <p className="msg-dim">Não achei um TPM ligado. Muitos PCs têm (Intel PTT ou AMD fTPM), desligado na BIOS. Sem TPM, a chave vem só da senha: use uma senha longa.</p>
      )}
      {err && <p className="msg-err">{err}</p>}
    </>
  );
}

function LogSection() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const load = async () => {
    setBusy(true);
    try {
      const n = await Messages.debugLog({ logcat: true });
      const js = readErrors();
      setText(
        [
          'Estoa · registro de erros · ' + new Date().toLocaleString('pt-BR'),
          '== Último fechamento por erro ==',
          n.crash || '(nenhum)',
          '== Erros da tela ==',
          js.length ? js.join('\n---\n') : '(nenhum)',
          '== Estoa (recente) ==',
          n.recent || '(vazio)',
          '== logcat do app ==',
          n.logcat || '(vazio)',
        ].join('\n'),
      );
    } catch (e) {
      setText('Não deu para ler o registro: ' + errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="msg-section">Registro de erros</div>
      <p className="msg-dim">Se algo travar ou a tela escurecer, abra aqui, copie e mande. Não tem senha nem mensagem no registro, mas tem nomes de contatos e horários.</p>
      {!text ? (
        <button className="msg-btn ghost" data-nav disabled={busy} onClick={load}>{busy ? 'Lendo…' : 'Ver registro'}</button>
      ) : (
        <>
          <pre className="msg-log">{text}</pre>
          <div className="msg-inline">
            <button className="msg-btn" data-nav onClick={() => Messages.copy({ text }).then(() => setCopied(true)).catch(() => {})}>
              {copied ? 'Copiado' : 'Copiar registro'}
            </button>
            <button className="msg-btn ghost" data-nav onClick={() => { Messages.clearCrash(); clearErrors(); setText(''); setCopied(false); }}>Limpar</button>
          </div>
        </>
      )}
    </>
  );
}


/** Imagem da conversa: vem do banco criptografado do Briar só quando aparece na tela. */
function Img({ im, tick, onOpen }: { im: { g: string; id: string; type: string }; tick: number; onOpen: (u: string) => void }) {
  const [url, setUrl] = useState<string | null>(imgCache.get(im.id) ?? null);
  useEffect(() => {
    if (url) return;
    let live = true;
    Messages.image(im)
      .then((r) => {
        if (live && r.ready && r.dataUrl) {
          imgCache.set(im.id, r.dataUrl);
          setUrl(r.dataUrl);
        }
      })
      .catch(() => {});
    return () => { live = false; };
  }, [im, url, tick]);
  if (!url) return <div className="msg-img wait">Imagem chegando…</div>;
  return <img className="msg-img" src={url} alt="Imagem" onClick={() => onOpen(url)} />;
}

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

/** Ver todos no mapa: abre os Mapas mostrando todo mundo que compartilha. */
export function openAllOnMap() {
  sessionStorage.setItem('estoa.maps.focus', JSON.stringify({ all: true }));
  window.dispatchEvent(new CustomEvent('estoaopen', { detail: { module: 'maps' } }));
}

/** Ver no mapa: abre o módulo Mapas centrado na pessoa. */
export function openOnMap(name: string, loc: { lat: number; lon: number; time: number }) {
  sessionStorage.setItem('estoa.maps.focus', JSON.stringify({ name, ...loc }));
  window.dispatchEvent(new CustomEvent('estoaopen', { detail: { module: 'maps' } }));
}

/** Compartilhar localização (validação): liga ou para, e mostra a da outra pessoa. */
function LocationCard({ contact, onError }: { contact: Contact; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    onError('');
    try {
      if (contact.sharing) await Messages.stopSharing({ id: contact.id });
      else await Messages.startSharing({ id: contact.id });
    } catch (e) {
      onError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="loc-card">
      {contact.loc ? (
        <div className="loc-row">
          <span>
            📍 <b>{contact.name}</b> compartilha com você · {ago(contact.loc.time)}
            {contact.loc.acc ? ` · ±${contact.loc.acc} m` : ''}
          </span>
          <button className="text-btn" data-nav onClick={() => openOnMap(contact.name, contact.loc!)}>Ver no mapa</button>
        </div>
      ) : (
        <p className="msg-dim msg-small">{contact.name} não está compartilhando a localização com você.</p>
      )}
      {isDesktop ? (
        <p className="msg-dim msg-small">O PC não tem GPS: daqui dá só para ver a localização que {contact.name} manda.</p>
      ) : (
      <div className="loc-row">
        <span className="msg-dim msg-small">
          {contact.sharing
            ? `Você está mandando sua localização a cada 30 min. ${contact.shareProblem ? contact.shareProblem : contact.sentAt ? `Última posição enviada ${ago(contact.sentAt)}.` : 'Procurando a primeira posição…'}`
            : `Mandar sua localização para ${contact.name} a cada 30 min, pelo mesmo caminho criptografado das mensagens.`}
        </span>
        <span className="loc-btns">
          {contact.sharing && (
            <button className="msg-btn ghost" data-nav onClick={() => Messages.sendLocationNow().catch((e) => onError(errMsg(e)))}>
              Mandar agora
            </button>
          )}
          <button className={'msg-btn' + (contact.sharing ? ' ghost' : '')} data-nav disabled={busy} onClick={toggle}>
            {contact.sharing ? 'Parar' : 'Compartilhar'}
          </button>
        </span>
      </div>
      )}
    </div>
  );
}
