import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Sheet } from '../components/Sheet';
import type { StData } from './DesktopApp';
import {
  bytes,
  errText,
  pct,
  shortId,
  st,
  stateLabel,
  typeLabel,
  versioningLabel,
  type Folder,
  type FolderType,
  type Versioning,
} from './syncthing';

const TYPES: FolderType[] = ['sendreceive', 'sendonly', 'receiveonly'];
const ESTOA_ID = 'estoa';

interface NewFolder {
  id: string;
  label: string;
  path: string;
  type: FolderType;
  devices: string[];
  /** Oferta vinda de outro aparelho: ao aceitar, some da lista. */
  fromOffer?: boolean;
}

function versioningFor(kind: string): Versioning {
  if (kind === 'trashcan') return { type: 'trashcan', params: { cleanoutDays: '0' } };
  if (kind === 'staggered') return { type: 'staggered', params: { maxAge: String(365 * 86400) } };
  return { type: '', params: {} };
}

export function FoldersTab({ data, refresh }: { data: StData; refresh: () => void }) {
  const [edit, setEdit] = useState<Folder | null>(null);
  const [add, setAdd] = useState<NewFolder | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const devName = (id: string) => data.devices.find((d) => d.deviceID === id)?.name || shortId(id);
  const others = data.devices.filter((d) => d.deviceID !== data.myID);
  const hasEstoa = data.folders.some((f) => f.id === ESTOA_ID);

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

  const createEstoa = async () => {
    const home: string = await invoke('home_dir');
    setAdd({
      id: ESTOA_ID,
      label: 'Estoa',
      path: `${home}/Estoa`,
      type: 'sendreceive',
      devices: others.map((d) => d.deviceID),
    });
  };

  const offers = Object.entries(data.pendingFolders).flatMap(([id, p]) =>
    Object.entries(p.offeredBy).map(([dev, o]) => ({ id, dev, label: o.label || id })),
  );

  return (
    <div className="list">
      {err && <div className="error-line">{err}</div>}

      {offers.map((o) => (
        <div key={o.id + o.dev} className="row offer">
          <div className="row-main">
            <div className="row-title">{o.label}</div>
            <div className="row-sub">{devName(o.dev)} quer compartilhar esta pasta</div>
          </div>
          <button
            className="text-btn"
            onClick={async () => {
              const home: string = await invoke('home_dir');
              setAdd({
                id: o.id,
                label: o.label,
                path: `${home}/${o.label.replace(/[/\\]/g, '-')}`,
                type: 'receiveonly',
                devices: [o.dev],
                fromOffer: true,
              });
            }}
          >
            Aceitar
          </button>
          <button className="text-btn dim" onClick={() => run(() => st.dismissFolder(o.id, o.dev))}>
            Ignorar
          </button>
        </div>
      ))}

      {data.folders.map((f) => {
        const s = data.status[f.id];
        const syncing = s && !f.paused && (s.state === 'syncing' || s.state === 'sync-preparing');
        const shared = f.devices.filter((d) => d.deviceID !== data.myID);
        return (
          <button key={f.id} className="row" onClick={() => setEdit(f)}>
            <div className="row-main">
              <div className="row-title">{f.label || f.id}</div>
              <div className="row-sub">{f.path}</div>
              <div className="row-sub">
                {typeLabel[f.type]} · {shared.length ? shared.map((d) => devName(d.deviceID)).join(', ') : 'sem aparelhos'}
                {s && ` · ${bytes(s.globalBytes)}`}
              </div>
              {syncing && (
                <div className="bar">
                  <span style={{ width: `${pct(s)}%` }} />
                </div>
              )}
            </div>
            <div className={'state' + (s && (s.errors || s.pullErrors) ? ' bad' : stateLabel(s, f.paused) === 'Em dia' ? ' ok' : '')}>
              {stateLabel(s, f.paused)}
            </div>
          </button>
        );
      })}

      {!data.folders.length && <div className="empty">Nenhuma pasta no Syncthing deste PC.</div>}

      <div className="actions">
        <button
          className="btn"
          onClick={() => setAdd({ id: '', label: '', path: '', type: 'sendreceive', devices: [] })}
        >
          Adicionar pasta
        </button>
        {!hasEstoa && (
          <button className="btn ghost" onClick={createEstoa}>
            Criar pasta Estoa
          </button>
        )}
      </div>
      {!hasEstoa && (
        <p className="hint">
          A pasta Estoa guarda os dados do próprio app (biblioteca, mapas, pontos salvos) e sincroniza com o celular.
        </p>
      )}

      {add && (
        <AddFolder
          init={add}
          devices={others}
          onClose={() => setAdd(null)}
          onSave={async (n) => {
            const ok = await run(async () => {
              await invoke('ensure_dir', { path: n.path });
              await st.addFolder(n);
            });
            if (ok) setAdd(null);
          }}
          err={err}
        />
      )}

      {edit && (
        <EditFolder
          folder={data.folders.find((f) => f.id === edit.id) ?? edit}
          devices={others}
          run={run}
          err={err}
          onClose={() => {
            setEdit(null);
            setErr(null);
          }}
        />
      )}
    </div>
  );
}

function slug(s: string) {
  const base = s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${base || 'pasta'}-${Math.random().toString(36).slice(2, 7)}`;
}

function AddFolder({
  init,
  devices,
  onClose,
  onSave,
  err,
}: {
  init: NewFolder;
  devices: { deviceID: string; name: string }[];
  onClose: () => void;
  onSave: (n: NewFolder) => void;
  err: string | null;
}) {
  const [f, setF] = useState(init);
  const set = (p: Partial<NewFolder>) => setF((x) => ({ ...x, ...p }));

  const pick = async () => {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const dir = await open({ directory: true, defaultPath: f.path || undefined, title: 'Escolher pasta' });
    if (typeof dir === 'string') set({ path: dir, label: f.label || dir.split('/').pop() || '' });
  };

  const ready = f.label.trim() && f.path.startsWith('/');

  return (
    <Sheet title={init.fromOffer ? 'Aceitar pasta' : 'Nova pasta'} onClose={onClose}>
      <div className="form">
        <label>
          Nome
          <input data-nav value={f.label} onChange={(e) => set({ label: e.target.value })} placeholder="Fotos" />
        </label>
        <label>
          Pasta no PC
          <span className="with-btn">
            <input value={f.path} onChange={(e) => set({ path: e.target.value })} placeholder="/mnt/dados/Fotos" />
            <button className="btn ghost small" onClick={pick}>
              Escolher
            </button>
          </span>
        </label>
        <TypePicker value={f.type} onChange={(type) => set({ type })} />
        <DevicePicker devices={devices} value={f.devices} onChange={(d) => set({ devices: d })} />
        {err && <div className="error-line">{err}</div>}
        <div className="form-actions">
          <button className="text-btn dim" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn"
            disabled={!ready}
            onClick={() => onSave({ ...f, label: f.label.trim(), id: f.id || slug(f.label) })}
          >
            {init.fromOffer ? 'Aceitar' : 'Adicionar'}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function EditFolder({
  folder: f,
  devices,
  run,
  err,
  onClose,
}: {
  folder: Folder;
  devices: { deviceID: string; name: string }[];
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  err: string | null;
  onClose: () => void;
}) {
  const [confirmDel, setConfirmDel] = useState(false);
  const shared = f.devices.map((d) => d.deviceID);
  const keep = f.devices.filter((d) => !devices.some((o) => o.deviceID === d.deviceID));

  return (
    <Sheet title={f.label || f.id} onClose={onClose}>
      <div className="form">
        <div className="dim small-text">{f.path}</div>
        <TypePicker value={f.type} onChange={(type) => run(() => st.patchFolder(f.id, { type }))} />
        <label>
          Histórico de arquivos apagados
          <select
            value={f.versioning?.type ?? ''}
            onChange={(e) => run(() => st.patchFolder(f.id, { versioning: { ...f.versioning, ...versioningFor(e.target.value) } }))}
          >
            {['', 'trashcan', 'staggered'].map((k) => (
              <option key={k} value={k}>
                {versioningLabel[k]}
                {k === 'trashcan' ? ' (guarda para sempre)' : k === 'staggered' ? ' (até 1 ano)' : ''}
              </option>
            ))}
            {!['', 'trashcan', 'staggered'].includes(f.versioning?.type ?? '') && (
              <option value={f.versioning.type}>{versioningLabel[f.versioning.type] ?? f.versioning.type}</option>
            )}
          </select>
        </label>
        <DevicePicker
          devices={devices}
          value={shared}
          onChange={(ids) =>
            run(() => st.patchFolder(f.id, { devices: [...keep, ...ids.map((deviceID) => ({ deviceID }))] }))
          }
        />
        {err && <div className="error-line">{err}</div>}
        <div className="form-actions wrap">
          <button
            className="btn ghost small"
            onClick={async () => {
              const { openPath } = await import('@tauri-apps/plugin-opener');
              openPath(f.path).catch(() => {});
            }}
          >
            Abrir pasta
          </button>
          <button className="btn ghost small" onClick={() => run(() => st.scan(f.id))}>
            Reler pasta
          </button>
          <button className="btn ghost small" onClick={() => run(() => st.patchFolder(f.id, { paused: !f.paused }))}>
            {f.paused ? 'Retomar' : 'Pausar'}
          </button>
          <button
            className={'btn ghost small' + (confirmDel ? ' danger' : '')}
            onClick={async () => {
              if (!confirmDel) return setConfirmDel(true);
              if (await run(() => st.deleteFolder(f.id))) onClose();
            }}
          >
            {confirmDel ? 'Confirmar: tirar do Syncthing' : 'Tirar do Syncthing'}
          </button>
        </div>
        {confirmDel && <div className="hint">Os arquivos continuam no PC. Só para de sincronizar.</div>}
      </div>
    </Sheet>
  );
}

function TypePicker({ value, onChange }: { value: FolderType; onChange: (t: FolderType) => void }) {
  return (
    <div className="seg-wrap">
      <div className="seg-label">Como sincroniza</div>
      <div className="seg">
        {TYPES.map((t) => (
          <button key={t} className={value === t ? 'on' : ''} onClick={() => onChange(t)}>
            {typeLabel[t]}
          </button>
        ))}
      </div>
    </div>
  );
}

function DevicePicker({
  devices,
  value,
  onChange,
}: {
  devices: { deviceID: string; name: string }[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  if (!devices.length) return <div className="hint">Nenhum aparelho ainda. Adicione o celular na aba APARELHOS.</div>;
  return (
    <div className="seg-wrap">
      <div className="seg-label">Compartilhar com</div>
      {devices.map((d) => (
        <label key={d.deviceID} className="check">
          <input
            type="checkbox"
            checked={value.includes(d.deviceID)}
            onChange={(e) =>
              onChange(e.target.checked ? [...value, d.deviceID] : value.filter((x) => x !== d.deviceID))
            }
          />
          {d.name || shortId(d.deviceID)}
        </label>
      ))}
    </div>
  );
}
