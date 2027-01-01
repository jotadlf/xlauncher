import { useState } from 'react';
import { Messages, errMsg } from '../../native/messages';
import './messages.css';

/**
 * Código secreto das conversas trancadas, criado na primeira vez que tranca.
 * Fica separado da senha do Estoa: ele é digitado na busca e aparece na tela.
 */
export function CodeSetup({ onDone, onClose, change }: { onDone: () => void; onClose: () => void; change?: boolean }) {
  const [old, setOld] = useState('');
  const [code, setCode] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;
    if (code.trim().length < 4) return setErr('Use pelo menos 4 caracteres.');
    if (code !== again) return setErr('Os dois códigos estão diferentes.');
    setBusy(true);
    setErr('');
    try {
      await Messages.lockCode!({ code, old: change ? old : undefined });
      onDone();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="msg-sheet-bg" onClick={onClose}>
      <div className="msg-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="msg-sheet-title">{change ? 'Trocar o código das conversas trancadas' : 'Crie o código das conversas trancadas'}</div>
        <p className="msg-dim msg-small">Para ver as conversas trancadas, digite este código na busca de conversas. Use um código diferente da senha do Estoa: o que se digita na busca aparece na tela.</p>
        {change && <input className="search" type="password" data-nav autoFocus placeholder="Código atual" value={old} autoComplete="off" onChange={(e) => setOld(e.target.value)} />}
        <input className="search" type="password" data-nav autoFocus={!change} placeholder="Código novo (4 ou mais)" value={code} autoComplete="off" onChange={(e) => setCode(e.target.value)} />
        <input className="search" type="password" data-nav placeholder="Repita o código" value={again} autoComplete="off" onChange={(e) => setAgain(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
        {err && <p className="msg-err">{err}</p>}
        <div className="loc-row">
          <button className="msg-btn ghost" data-nav onClick={onClose}>Cancelar</button>
          <button className="msg-btn" data-nav disabled={busy} onClick={go}>{busy ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </div>
    </div>
  );
}

