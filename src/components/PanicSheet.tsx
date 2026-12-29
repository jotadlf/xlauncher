import { useState } from 'react';
import { Messages, errMsg } from '../native/messages';
import { Sheet } from './Sheet';
import { isDesktop } from '../platform';

/**
 * Botão de pânico da tela inicial. Não pede a senha do Estoa (tem que ser
 * rápido); pede só que a pessoa escreva APAGAR. Destrói a chave no chip,
 * apaga o perfil e as mensagens (e, se marcar, mapas, livros, arquivos e
 * Estoque) e no fim abre a tela de desinstalar do Android.
 */
export function PanicSheet({ onClose }: { onClose: () => void }) {
  const [word, setWord] = useState('');
  // No PC o pânico apaga só as Mensagens (decisão dele): Arquivos, Biblioteca, Mapas e Estoque ficam
  const [all, setAll] = useState(!isDesktop);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = word.trim() === 'APAGAR';
  return (
    <Sheet title="Pânico" onClose={onClose}>
      <div className="panic">
        {isDesktop ? (
          <p>Apaga a chave, o perfil, os contatos e as mensagens deste PC na hora. Não tem volta. Arquivos, Biblioteca, Mapas e Estoque continuam.</p>
        ) : (
          <>
            <p>Destrói a chave no chip do celular e apaga o perfil, os contatos e as mensagens na hora. Não tem volta. No fim, o Android pergunta se quer desinstalar o Estoa.</p>
            <label className="panic-check">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Apagar também mapas, livros, arquivos e Estoque
            </label>
          </>
        )}
        <input className="search" data-nav autoFocus placeholder="Escreva APAGAR para confirmar" value={word} autoCapitalize="characters" autoComplete="off" onChange={(e) => setWord(e.target.value)} />
        {err && <p className="panic-err">{err}</p>}
        <button className="panic-btn" data-nav disabled={!ok || busy} onClick={() => {
          setBusy(true);
          Messages.panic({ confirm: word.trim(), all })
            // No PC o Estoa continua aberto: recarrega para não sobrar nada das Mensagens na memória da tela
            .then(() => { if (isDesktop) window.location.reload(); })
            .catch((e) => { setErr(errMsg(e)); setBusy(false); });
        }}>
          {busy ? 'Apagando…' : 'Apagar para sempre'}
        </button>
        <button className="panic-cancel" data-nav onClick={onClose}>Cancelar</button>
      </div>
    </Sheet>
  );
}
