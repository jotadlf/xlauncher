import { useEffect, useState } from 'react';
import { Stock, stockFilesAvailable } from '../../native/stock';
import { Sync } from '../../native/sync';
import { useSync, api } from '../sync/useSync';
import { stateLabel } from '../sync/api';
import { STOCK_FOLDER_ID } from './useStock';

/**
 * Compartilhar o Estoque com outro celular que tem o Estoa, pelo motor de
 * sincronização que já vem no app (o mesmo do módulo Arquivos). A pasta tem
 * sempre o mesmo ID nos dois aparelhos, então basta aceitar.
 */
export function StockShare({ lastPeer, fileError, onSynced }: { lastPeer: number; fileError: string; onSynced: () => void }) {
  const { s, refresh, others, deviceName } = useSync();
  const [dir, setDir] = useState('');
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    Stock.dir().then((r) => setDir(r.path)).catch(() => {});
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
      await refresh();
      onSynced();
    } catch (e) {
      setErr(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const folder = s.folders.find((f) => f.id === STOCK_FOLDER_ID);
  const pending = s.pendingFolders.find((f) => f.id === STOCK_FOLDER_ID);
  const status = folder ? s.status[folder.id] : undefined;

  const how = (
    <p className="st-hint">
      O Estoque vai pela sincronização do próprio Estoa, direto entre os aparelhos, sem servidor. Cada aparelho grava o seu arquivo e lê
      o do outro; quando os dois mudam o mesmo item, vale a mudança mais recente.
    </p>
  );

  if (!stockFilesAvailable)
    return (
      <>
        <p className="st-hint">Compartilhar funciona no celular. Aqui o Estoque fica só neste aparelho.</p>
        {how}
      </>
    );

  if (!s.info) return <p className="st-hint">Carregando…</p>;

  if (!s.info.available) return <p className="st-hint">O motor de sincronização não veio neste APK.</p>;

  if (!s.info.enabled || !s.ready)
    return (
      <>
        {how}
        <p className="st-hint">{s.info.enabled ? 'Ligando a sincronização…' : 'A sincronização está desligada.'}</p>
        {!s.info.enabled && (
          <button className="st-cta" data-nav disabled={busy} onClick={() => run(() => Sync.setEnabled({ value: true }))}>
            Ligar sincronização
          </button>
        )}
      </>
    );

  if (folder) {
    const inFolder = new Set(folder.devices.map((d) => d.deviceID));
    const notYet = others.filter((d) => !inFolder.has(d.deviceID));
    return (
      <>
        <div className="st-goal">
          <div className="st-card-head"><span>Estoque compartilhado</span><b>{stateLabel(status, folder.paused)}</b></div>
          <small>{lastPeer ? `Última mudança do outro aparelho: ${new Date(lastPeer).toLocaleString('pt-BR')}` : 'Ainda não chegou nada do outro aparelho.'}</small>
        </div>
        <section className="st-section">
          <h2><span>Com quem</span></h2>
          <div className="st-list">
            {folder.devices.filter((d) => d.deviceID !== s.myId).map((d) => (
              <div className="st-row" key={d.deviceID}>
                <div className="st-row-text"><b>{deviceName(d.deviceID)}</b><small>{s.connections[d.deviceID]?.connected ? 'Conectado agora' : 'Fora de alcance'}</small></div>
              </div>
            ))}
            {notYet.map((d) => (
              <div className="st-row" key={d.deviceID}>
                <div className="st-row-text"><b>{d.name || d.deviceID.slice(0, 7)}</b><small>Ainda não recebe o Estoque</small></div>
                <button className="text-btn" data-nav disabled={busy} onClick={() => run(() => api.saveFolder({ ...folder, devices: [...folder.devices, { deviceID: d.deviceID, introducedBy: '', encryptionPassword: '' }] }))}>
                  Compartilhar
                </button>
              </div>
            ))}
          </div>
        </section>
        {how}
        {(err || fileError) && <div className="st-error">{err || fileError}</div>}
      </>
    );
  }

  if (pending)
    return (
      <>
        <div className="st-goal">
          <div className="st-card-head"><span>Estoque recebido</span></div>
          <small>{pending.offeredBy.map((o) => deviceName(o.deviceID)).join(', ')} quer compartilhar o Estoque com este aparelho.</small>
        </div>
        <button
          className="st-cta"
          data-nav
          disabled={busy || !dir}
          onClick={() =>
            run(() => api.addFolder({ id: STOCK_FOLDER_ID, label: 'Estoque', path: dir, type: 'sendreceive', devices: pending.offeredBy.map((o) => o.deviceID) }))
          }
        >
          Aceitar e juntar com o meu
        </button>
        <p className="st-hint">O que já está registrado aqui não se perde: os dois estoques são juntados.</p>
        {how}
        {err && <div className="st-error">{err}</div>}
      </>
    );

  return (
    <>
      {how}
      {others.length ? (
        <>
          <section className="st-section">
            <h2><span>Compartilhar com</span></h2>
            <div className="st-list">
              {others.map((d) => {
                const on = pick.includes(d.deviceID);
                return (
                  <button className="st-row st-toggle" data-nav key={d.deviceID} onClick={() => setPick(on ? pick.filter((x) => x !== d.deviceID) : [...pick, d.deviceID])}>
                    <div className="st-row-text"><b>{d.name || d.deviceID.slice(0, 7)}</b><small>{s.connections[d.deviceID]?.connected ? 'Conectado agora' : 'Fora de alcance'}</small></div>
                    <span className={'st-switch' + (on ? ' on' : '')} />
                  </button>
                );
              })}
            </div>
          </section>
          <button
            className="st-cta"
            data-nav
            disabled={busy || !dir || !pick.length}
            onClick={() => run(() => api.addFolder({ id: STOCK_FOLDER_ID, label: 'Estoque', path: dir, type: 'sendreceive', devices: pick }))}
          >
            Compartilhar Estoque
          </button>
          <p className="st-hint">No outro aparelho, abra Estoque › Compartilhar e toque em Aceitar.</p>
        </>
      ) : (
        <p className="st-hint">Primeiro conecte o outro aparelho em Arquivos › Aparelhos. Depois volte aqui.</p>
      )}
      {err && <div className="st-error">{err}</div>}
    </>
  );
}
