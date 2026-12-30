import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Messages, type MsgStatus } from '../native/messages';
import { CreateAccount, SignIn } from '../modules/messages/MessagesScreen';

/**
 * Trava do Bunker: Arquivos, Biblioteca, Mapas, Mensagens e Estoque só abrem com
 * a senha do Estoa (a mesma das Mensagens). A tela inicial e os apps ficam livres.
 */
export function BunkerLock({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const [st, setSt] = useState<MsgStatus | null>(null);
  const refresh = useCallback(() => {
    Messages.status().then(setSt).catch(() => setSt({ state: 'error', error: 'Chat Seguro indisponível' }));
  }, []);
  useEffect(() => {
    refresh();
    const h = Messages.addListener('changed', (ev) => { if (ev.what === 'state') refresh(); });
    const poll = window.setInterval(refresh, 3000);
    return () => { h.then((x) => x.remove()); clearInterval(poll); };
  }, [refresh]);
  if (st?.state === 'running') return <>{children}</>;
  return (
    <div className="panel msg">
      <div className="panel-head">
        <div className="panel-title">{title}</div>
        <button className="text-btn" data-nav onClick={onClose}>Fechar</button>
      </div>
      {!st ? (
        <div className="msg-center">Carregando…</div>
      ) : st.state === 'no_account' ? (
        <>
          <p className="msg-dim msg-form">Para abrir o Bunker, crie a senha do Estoa. Ela também é o seu perfil do Chat Seguro.</p>
          <CreateAccount onDone={refresh} />
        </>
      ) : st.state === 'locked' ? (
        <SignIn onDone={refresh} />
      ) : st.state === 'starting' ? (
        <div className="msg-center">
          <div className="msg-spin" />
          <p>Abrindo…</p>
        </div>
      ) : (
        <div className="msg-center"><p>{st.error ?? 'Não deu para abrir'}</p></div>
      )}
    </div>
  );
}
