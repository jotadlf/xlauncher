import { useCallback, useEffect, useRef, useState } from 'react';
import { Messages, errMsg, type Contact, type Mailbox, type Message, type MsgStatus, type Pending } from '../../native/messages';
import './messages.css';

/**
 * Etapa 5: Mensagens no protocolo do Briar. Criptografado de ponta a ponta,
 * pelo Tor (ou Wi-Fi local), salvo só no celular. Sem servidor central.
 */

type View =
  | { kind: 'list' }
  | { kind: 'chat'; contact: Contact }
  | { kind: 'add' }
  | { kind: 'mailbox' }
  | { kind: 'more' };

const PENDING_TEXT: Record<Pending['state'], string> = {
  WAITING_FOR_CONNECTION: 'Esperando a pessoa adicionar o seu link',
  OFFLINE: 'A pessoa está desligada',
  CONNECTING: 'Conectando…',
  ADDING_CONTACT: 'Adicionando…',
  FAILED: 'Não deu certo. Remova e tente de novo',
};

function torText(s?: string) {
  if (s === 'ACTIVE') return 'Tor conectado';
  if (s === 'ENABLING') return 'Tor ligando…';
  if (s === 'INACTIVE') return 'Tor sem internet';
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
  const [view, setView] = useState<View>({ kind: 'list' });
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => {
    Messages.status().then(setStatus).catch((e) => setStatus({ state: 'error', error: errMsg(e) }));
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    refresh();
    const h = Messages.addListener('changed', () => refresh());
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
      window.removeEventListener('estoaback', onBack);
    };
  }, [refresh]);

  useEffect(() => {
    if (view.kind !== 'chat') Messages.setOpen({ id: -1 }).catch(() => {});
  }, [view]);

  const back = () => (view.kind === 'list' ? onClose() : setView({ kind: 'list' }));
  const title =
    view.kind === 'chat' ? view.contact.name : view.kind === 'add' ? 'Adicionar contato' : view.kind === 'mailbox' ? 'Caixa postal' : view.kind === 'more' ? 'Mensagens' : 'Mensagens';

  return (
    <div className="panel msg">
      <div className="panel-head">
        <div className="panel-title">{title}</div>
        <button className="text-btn" data-nav onClick={back}>
          {view.kind === 'list' ? 'Fechar' : 'Voltar'}
        </button>
      </div>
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
        <Chat contact={view.contact} tick={tick} />
      ) : view.kind === 'add' ? (
        <AddContact onDone={() => setView({ kind: 'list' })} />
      ) : view.kind === 'mailbox' ? (
        <MailboxView tick={tick} />
      ) : view.kind === 'more' ? (
        <More />
      ) : (
        <ContactList status={status} tick={tick} onOpen={(c) => setView({ kind: 'chat', contact: c })} onAdd={() => setView({ kind: 'add' })} onMailbox={() => setView({ kind: 'mailbox' })} onMore={() => setView({ kind: 'more' })} />
      )}
    </div>
  );
}

function CreateAccount({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setErr('');
    if (!name.trim()) return setErr('Escreva um nome');
    if (pw.length < 8) return setErr('Senha com 8 letras ou mais');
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
        Seu perfil fica só neste celular. Não tem conta em servidor, nem número de telefone. As mensagens vão
        criptografadas pelo Tor, igual ao Briar.
      </p>
      <input className="search" data-nav placeholder="Seu nome (os contatos veem)" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
      <input className="search" data-nav type="password" placeholder="Senha (8 letras ou mais)" value={pw} onChange={(e) => setPw(e.target.value)} />
      <input className="search" data-nav type="password" placeholder="Repita a senha" value={pw2} onChange={(e) => setPw2(e.target.value)} />
      <p className="msg-warn">Se esquecer a senha, não tem como recuperar. Só apagando o perfil e começando de novo.</p>
      {err && <p className="msg-err">{err}</p>}
      <button className="msg-btn" data-nav disabled={busy} onClick={go}>
        {busy ? 'Criando…' : 'Criar perfil'}
      </button>
    </div>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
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
      <p className="msg-dim">As mensagens estão trancadas. Digite a senha para ligar.</p>
      <input className="search" data-nav autoFocus type="password" placeholder="Senha" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
      {err && <p className="msg-err">{err}</p>}
      <button className="msg-btn" data-nav disabled={busy || !pw} onClick={go}>
        {busy ? 'Abrindo…' : 'Entrar'}
      </button>
    </div>
  );
}

function ContactList(p: { status: MsgStatus; tick: number; onOpen: (c: Contact) => void; onAdd: () => void; onMailbox: () => void; onMore: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  useEffect(() => {
    Messages.contacts().then((r) => {
      setContacts(r.contacts);
      setPending(r.pending);
    }).catch(() => {});
  }, [p.tick]);
  return (
    <div className="msg-body">
      <div className="msg-net">
        <span className={'msg-dot' + (p.status.tor === 'ACTIVE' ? ' on' : '')} /> {torText(p.status.tor)}
        {p.status.wifi === 'ACTIVE' && <span className="msg-dim"> · Wi-Fi local</span>}
      </div>
      <div className="msg-actions">
        <button className="msg-btn" data-nav onClick={p.onAdd}>Adicionar contato</button>
        <button className="msg-btn ghost" data-nav onClick={p.onMailbox}>Caixa postal</button>
        <button className="msg-btn ghost" data-nav onClick={p.onMore}>Mais</button>
      </div>
      {contacts.length === 0 && pending.length === 0 && (
        <p className="msg-center msg-dim">Nenhum contato ainda. Troque links com alguém em “Adicionar contato”.</p>
      )}
      {contacts.map((c) => (
        <button key={c.id} className="msg-row" data-nav onClick={() => p.onOpen(c)}>
          <span className={'msg-dot' + (c.connected ? ' on' : '')} />
          <span className="msg-row-name">{c.name}</span>
          {c.unread > 0 && <span className="msg-badge">{c.unread}</span>}
          <span className="msg-dim">{when(c.last)}</span>
        </button>
      ))}
      {pending.length > 0 && <div className="msg-section">Esperando</div>}
      {pending.map((x) => (
        <div key={x.id} className="msg-row static">
          <span className="msg-row-name">
            {x.alias}
            <span className="msg-dim msg-small">{PENDING_TEXT[x.state]}</span>
          </span>
          <button className="text-btn" data-nav onClick={() => Messages.removePending({ id: x.id })}>Remover</button>
        </div>
      ))}
    </div>
  );
}

function AddContact({ onDone }: { onDone: () => void }) {
  const [link, setLink] = useState('');
  const [mine, setMine] = useState('');
  const [alias, setAlias] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    Messages.profile().then((p) => setMine(p.link)).catch((e) => setErr(errMsg(e)));
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(mine);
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
  return (
    <div className="msg-body msg-form">
      <p className="msg-dim">Os dois precisam fazer isto: mandar o próprio link e colar o link do outro. Funciona também com quem usa o app Briar.</p>
      <div className="msg-section">1. Seu link</div>
      <div className="msg-link" onClick={copy}>{mine || '…'}</div>
      <button className="msg-btn ghost" data-nav onClick={copy}>{copied ? 'Copiado' : 'Copiar meu link'}</button>
      <p className="msg-dim msg-small">Mande por onde quiser (pessoalmente é o mais seguro). O link sozinho não dá acesso às suas mensagens.</p>
      <div className="msg-section">2. Link da outra pessoa</div>
      <div className="msg-inline">
        <input className="search" data-nav placeholder="briar://…" value={link} onChange={(e) => setLink(e.target.value)} />
        <button className="text-btn" data-nav onClick={paste}>Colar</button>
      </div>
      <input className="search" data-nav placeholder="Nome para essa pessoa" value={alias} maxLength={50} onChange={(e) => setAlias(e.target.value)} />
      {err && <p className="msg-err">{err}</p>}
      <button className="msg-btn" data-nav disabled={!link.trim() || !alias.trim()} onClick={add}>Adicionar</button>
    </div>
  );
}

function Chat({ contact, tick }: { contact: Contact; tick: number }) {
  const [list, setList] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    Messages.setOpen({ id: contact.id }).catch(() => {});
  }, [contact.id]);
  useEffect(() => {
    Messages.messages({ id: contact.id }).then((r) => setList(r.messages)).catch((e) => setErr(errMsg(e)));
  }, [contact.id, tick]);
  useEffect(() => end.current?.scrollIntoView(), [list.length]);
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setErr('');
    try {
      await Messages.send({ id: contact.id, text: t });
      setText('');
      const r = await Messages.messages({ id: contact.id });
      setList(r.messages);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  return (
    <>
      <div className="msg-chat">
        {list.length === 0 && <p className="msg-center msg-dim">Nenhuma mensagem. Mesmo com a pessoa desligada, a mensagem fica guardada e sai quando ela ligar (ou pela caixa postal).</p>}
        {list.map((m) => (
          <div key={m.id} className={'msg-bubble' + (m.local ? ' me' : '')}>
            {m.kind === 'text' ? m.text ?? '' : <i className="msg-dim">(item do Briar que o Estoa ainda não mostra)</i>}
            {!!m.attachments && <i className="msg-dim"> [imagem: abra no Briar]</i>}
            <span className="msg-meta">
              {when(m.time)}
              {m.local && (m.seen ? ' ✓✓' : m.sent ? ' ✓' : ' …')}
            </span>
          </div>
        ))}
        <div ref={end} />
      </div>
      {err && <p className="msg-err">{err}</p>}
      <div className="msg-inline msg-compose">
        <textarea className="search" data-nav rows={1} placeholder="Mensagem" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="msg-btn" data-nav disabled={!text.trim()} onClick={send}>Enviar</button>
      </div>
      <p className="msg-dim msg-small">… guardada no celular · ✓ saiu · ✓✓ chegou</p>
    </>
  );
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
        <li>Quando ele mostrar o código QR, toque na opção de ver o link em texto e copie (briar-mailbox://…).</li>
        <li>Mande esse texto para este celular e cole abaixo.</li>
      </ol>
      <input className="search" data-nav placeholder="briar-mailbox://…" value={text} onChange={(e) => setText(e.target.value)} />
      {msg && <p className="msg-err">{msg}</p>}
      <button className="msg-btn" data-nav disabled={!text.trim()} onClick={() => Messages.pairMailbox({ text }).then(() => setMsg('Pareando…')).catch((e) => setMsg(errMsg(e)))}>
        Parear
      </button>
    </div>
  );
}

function More() {
  const [battery, setBattery] = useState<boolean | null>(null);
  const [me, setMe] = useState('');
  useEffect(() => {
    Messages.batteryInfo().then((b) => setBattery(b.ignoring)).catch(() => {});
    Messages.profile().then((p) => setMe(p.name)).catch(() => {});
  }, []);
  return (
    <div className="msg-body msg-form">
      {me && <p>Seu nome: <b>{me}</b></p>}
      <div className="msg-section">Segundo plano</div>
      {battery ? (
        <p className="msg-dim">O Android não vai pausar as mensagens. ✓</p>
      ) : (
        <>
          <p className="msg-dim">Para receber com a tela desligada, deixe o Estoa fora da economia de bateria.</p>
          <button className="msg-btn ghost" data-nav onClick={() => Messages.askBattery()}>Não economizar bateria</button>
        </>
      )}
      <div className="msg-section">Trancar</div>
      <p className="msg-dim">Desliga o Tor e tranca as mensagens. O Estoa reinicia e pede a senha na próxima vez.</p>
      <button className="msg-btn ghost" data-nav onClick={() => Messages.shutdown()}>Desligar e trancar</button>
    </div>
  );
}
