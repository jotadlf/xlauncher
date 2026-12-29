import { useState } from 'react';
import { Sheet } from '../components/Sheet';
import type { StData } from './DesktopApp';
import { errText, shortId, st, type Device } from './syncthing';

const ID_RE = /^[A-Z2-7]{7}(-[A-Z2-7]{7}){7}$/;

export function DevicesTab({ data, refresh }: { data: StData; refresh: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [add, setAdd] = useState<{ id: string; name: string } | null>(null);
  const [edit, setEdit] = useState<Device | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      setErr(null);
      await fn();
      refresh();
      return true;
    } catch (e) {
      setErr(errText(e));
      return false;
    }
  };

  const others = data.devices.filter((d) => d.deviceID !== data.myID);
  const folderCount = (id: string) => data.folders.filter((f) => f.devices.some((d) => d.deviceID === id)).length;

  return (
    <div className="list">
      {err && <div className="error-line">{err}</div>}

      <div className="row static">
        <div className="row-main">
          <div className="row-title">Este PC</div>
          <div className="row-sub mono">{data.myID}</div>
        </div>
        <button
          className="text-btn"
          onClick={() => {
            navigator.clipboard?.writeText(data.myID).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            });
          }}
        >
          {copied ? 'Copiado' : 'Copiar ID'}
        </button>
      </div>

      {Object.entries(data.pendingDevices).map(([id, p]) => (
        <div key={id} className="row offer">
          <div className="row-main">
            <div className="row-title">{p.name || shortId(id)}</div>
            <div className="row-sub">Quer se conectar a este PC · {shortId(id)}</div>
          </div>
          <button className="text-btn" onClick={() => setAdd({ id, name: p.name || '' })}>
            Aceitar
          </button>
          <button className="text-btn dim" onClick={() => run(() => st.dismissDevice(id))}>
            Ignorar
          </button>
        </div>
      ))}

      {others.map((d) => {
        const c = data.connected[d.deviceID];
        const on = !!c?.connected;
        return (
          <button key={d.deviceID} className="row" onClick={() => setEdit(d)}>
            <div className="row-main">
              <div className="row-title">{d.name || shortId(d.deviceID)}</div>
              <div className="row-sub">
                {folderCount(d.deviceID)} pasta(s) · {shortId(d.deviceID)}
              </div>
            </div>
            <div className={'state' + (d.paused ? '' : on ? ' ok' : '')}>
              {d.paused ? 'Pausado' : on ? 'Conectado' : 'Desconectado'}
            </div>
          </button>
        );
      })}

      {!others.length && <div className="empty">Nenhum aparelho ainda.</div>}

      <div className="actions">
        <button className="btn" onClick={() => setAdd({ id: '', name: '' })}>
          Adicionar aparelho
        </button>
      </div>
      <p className="hint">
        No celular, abra o Syncthing (ou o Estoa) e copie o ID do aparelho. Aqui, cole o ID. Os dois precisam estar na mesma rede
        ou com internet.
      </p>

      {add && (
        <Sheet title="Adicionar aparelho" onClose={() => setAdd(null)}>
          <div className="form">
            <label>
              ID do aparelho
              <input
                data-nav
                className="mono"
                value={add.id}
                onChange={(e) => setAdd({ ...add, id: e.target.value.toUpperCase().replace(/\s+/g, '') })}
                placeholder="XXXXXXX-XXXXXXX-…"
              />
            </label>
            <label>
              Nome
              <input value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} placeholder="Celular" />
            </label>
            {add.id && !ID_RE.test(add.id) && <div className="hint">O ID tem 8 blocos de 7 letras e números.</div>}
            {err && <div className="error-line">{err}</div>}
            <div className="form-actions">
              <button className="text-btn dim" onClick={() => setAdd(null)}>
                Cancelar
              </button>
              <button
                className="btn"
                disabled={!ID_RE.test(add.id) || !add.name.trim()}
                onClick={async () => {
                  if (await run(() => st.addDevice(add.id, add.name.trim()))) setAdd(null);
                }}
              >
                Adicionar
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {edit && <EditDevice device={data.devices.find((d) => d.deviceID === edit.deviceID) ?? edit} run={run} err={err} onClose={() => { setEdit(null); setErr(null); }} />}
    </div>
  );
}

function EditDevice({
  device: d,
  run,
  err,
  onClose,
}: {
  device: Device;
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  err: string | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(d.name);
  const [confirmDel, setConfirmDel] = useState(false);
  return (
    <Sheet title={d.name || shortId(d.deviceID)} onClose={onClose}>
      <div className="form">
        <div className="dim small-text mono">{d.deviceID}</div>
        <label>
          Nome
          <span className="with-btn">
            <input data-nav value={name} onChange={(e) => setName(e.target.value)} />
            <button
              className="btn ghost small"
              disabled={!name.trim() || name === d.name}
              onClick={() => run(() => st.patchDevice(d.deviceID, { name: name.trim() }))}
            >
              Salvar
            </button>
          </span>
        </label>
        {err && <div className="error-line">{err}</div>}
        <div className="form-actions wrap">
          <button className="btn ghost small" onClick={() => run(() => st.patchDevice(d.deviceID, { paused: !d.paused }))}>
            {d.paused ? 'Retomar' : 'Pausar'}
          </button>
          <button
            className={'btn ghost small' + (confirmDel ? ' danger' : '')}
            onClick={async () => {
              if (!confirmDel) return setConfirmDel(true);
              if (await run(() => st.deleteDevice(d.deviceID))) onClose();
            }}
          >
            {confirmDel ? 'Confirmar: remover' : 'Remover aparelho'}
          </button>
        </div>
        {confirmDel && <div className="hint">Para de sincronizar com este aparelho. Nenhum arquivo é apagado.</div>}
      </div>
    </Sheet>
  );
}
