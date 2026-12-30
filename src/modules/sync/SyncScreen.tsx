import { useEffect, useState, type ReactNode } from 'react';
import { takeSection } from '../../settingsLink';
import { Sync } from '../../native/sync';
import { isDesktop } from '../../platform';
import { FOLDER_TYPES, formatBytes, newFolderId, stateLabel, trashDays, withTrash, type DeviceCfg, type FolderCfg, type FolderType } from './api';
import { api, useSync } from './useSync';

/**
 * Módulo Arquivos: motor de sincronização embutido (Syncthing).
 * Telas: início (liga/desliga, pastas, aparelhos, pedidos), pasta,
 * aparelho, seletor de pasta, meu ID (QR), importar/exportar, registro.
 */

type View =
  | { v: 'home' }
  | { v: 'folder'; folder?: FolderCfg; offer?: { id: string; label: string; from: string[] } }
  | { v: 'device'; device?: DeviceCfg; prefill?: { id: string; name: string } }
  | { v: 'myid' }
  | { v: 'more' }
  | { v: 'log' };

const typeLabel = (t: string) => FOLDER_TYPES.find((x) => x.id === t)?.label ?? t;

export function SyncScreen({ onClose }: { onClose: () => void }) {
  const sync = useSync();
  const [view, setView] = useState<View>(() => (takeSection('sync') ? { v: 'more' } : { v: 'home' }));
  const home = () => {
    setView({ v: 'home' });
    sync.refresh();
  };

  // Botão Voltar do Android: sai da subtela antes de fechar o módulo.
  useEffect(() => {
    const onBack = (e: Event) => {
      if (view.v !== 'home') {
        e.preventDefault();
        setView({ v: 'home' });
      }
    };
    window.addEventListener('estoaback', onBack);
    return () => window.removeEventListener('estoaback', onBack);
  }, [view.v]);

  if (view.v === 'folder') return <FolderForm sync={sync} folder={view.folder} offer={view.offer} onDone={home} />;
  if (view.v === 'device') return <DeviceForm sync={sync} device={view.device} prefill={view.prefill} onDone={home} />;
  if (view.v === 'myid') return <MyId id={sync.s.myId} onDone={home} />;
  if (view.v === 'more') return <More sync={sync} onDone={home} onLog={() => setView({ v: 'log' })} />;
  if (view.v === 'log') return <Log onDone={() => setView({ v: 'more' })} />;

  const { s, others, deviceName } = sync;
  const info = s.info;
  const on = !!info?.enabled;

  return (
    <Panel title="Arquivos" onBack={onClose} back="Fechar">
      {info && !info.available && (
        <div className="warn">Esta versão do Estoa veio sem o motor de sincronização. Instale a mais nova.</div>
      )}

      <div className="card">
        <Toggle
          label="Sincronização"
          sub={!on ? 'Desligada' : info?.pausedNoWifi ? 'Pausada: sem Wi-Fi' : info?.pausedNoCharge ? 'Pausada: fora da tomada' : s.ready ? 'Ligada' : 'Ligando…'}
          value={on}
          onChange={async (v) => {
            await Sync.setEnabled({ value: v });
            if (v && info && !info.notifications) Sync.requestNotifications();
            sync.refresh();
          }}
        />
        {!isDesktop && <Toggle
          label="Só no Wi-Fi"
          sub="Fora do Wi-Fi as conexões ficam pausadas"
          value={!!info?.wifiOnly}
          onChange={async (v) => {
            await Sync.setWifiOnly({ value: v });
            sync.refresh();
          }}
        />}
        {!isDesktop && <Toggle
          label="Só na tomada"
          sub="Fora da tomada as conexões ficam pausadas (economiza bateria)"
          value={!!info?.chargingOnly}
          onChange={async (v) => {
            await Sync.setChargingOnly({ value: v });
            sync.refresh();
          }}
        />}
      </div>

      {info && !info.storage && (
        <Action text="Permita o acesso a todos os arquivos, senão o Estoa não lê as fotos." btn="Permitir" onClick={() => Sync.openStorageSettings()} />
      )}
      {info && on && !info.battery && (
        <Action text="Tire o Estoa da economia de bateria para sincronizar com a tela desligada." btn="Ajustar" onClick={() => Sync.openBatterySettings()} />
      )}

      {s.pendingDevices.map((p) => (
        <div className="card" key={p.deviceID}>
          <div className="row-title">{p.name || 'Aparelho novo'} quer se conectar</div>
          <div className="row-sub mono">{p.deviceID.slice(0, 15)}… · {p.address}</div>
          <div className="btns">
            <button className="btn" data-nav onClick={() => setView({ v: 'device', prefill: { id: p.deviceID, name: p.name } })}>
              Aceitar
            </button>
            <button className="btn ghost" data-nav onClick={() => api.dismissDevice(p.deviceID).then(sync.refresh)}>
              Ignorar
            </button>
          </div>
        </div>
      ))}

      {s.pendingFolders.map((p) => (
        <div className="card" key={p.id}>
          <div className="row-title">
            {p.offeredBy.map((o) => deviceName(o.deviceID)).join(', ')} compartilhou “{p.label}”
          </div>
          <div className="btns">
            <button
              className="btn"
              data-nav
              onClick={() => setView({ v: 'folder', offer: { id: p.id, label: p.label, from: p.offeredBy.map((o) => o.deviceID) } })}
            >
              Aceitar
            </button>
            <button className="btn ghost" data-nav onClick={() => api.dismissFolder(p.id).then(sync.refresh)}>
              Ignorar
            </button>
          </div>
        </div>
      ))}

      <Section title="PASTAS" add={s.ready ? () => setView({ v: 'folder' }) : undefined} />
      {!s.ready && on && <div className="row-sub pad">Esperando o motor…</div>}
      {s.ready && !s.folders.length && <div className="row-sub pad">Nenhuma pasta. Toque em + para adicionar.</div>}
      {s.folders.map((f) => {
        const st = s.status[f.id];
        const shared = f.devices.filter((d) => d.deviceID !== s.myId).map((d) => deviceName(d.deviceID));
        return (
          <button key={f.id} className="row" data-nav onClick={() => setView({ v: 'folder', folder: f })}>
            <span className="row-main">
              <span className="row-title">{f.label || f.id}</span>
              <span className="row-sub">
                {typeLabel(f.type)} · {shared.length ? shared.join(', ') : 'sem aparelhos'}
              </span>
              <span className="row-sub">
                {st ? `${st.localFiles} arquivos · ${formatBytes(st.localBytes)}` : f.path}
              </span>
            </span>
            <span className={'badge' + (st?.state === 'error' ? ' bad' : '')}>{stateLabel(st, f.paused)}</span>
          </button>
        );
      })}

      <Section title="APARELHOS" add={s.ready ? () => setView({ v: 'device' }) : undefined} />
      {s.ready && (
        <button className="row" data-nav onClick={() => setView({ v: 'myid' })}>
          <span className="row-main">
            <span className="row-title">Este aparelho</span>
            <span className="row-sub mono">{s.myId.slice(0, 7)} · mostrar QR</span>
            <Livre pct={s.space[s.myId]} />
          </span>
        </button>
      )}
      {others.map((d) => {
        const c = s.connections[d.deviceID];
        return (
          <button key={d.deviceID} className="row" data-nav onClick={() => setView({ v: 'device', device: d })}>
            <span className="row-main">
              <span className="row-title">{d.name || d.deviceID.slice(0, 7)}</span>
              <span className="row-sub mono">{d.deviceID.slice(0, 7)}</span>
              <Livre pct={s.space[d.deviceID]} />
            </span>
            <span className={'badge' + (c?.connected ? ' ok' : '')}>
              {d.paused || c?.paused ? 'Pausado' : c?.connected ? 'Conectado' : 'Fora de alcance'}
            </span>
          </button>
        );
      })}

      <button className="text-btn more" data-nav onClick={() => setView({ v: 'more' })}>
        Mais opções
      </button>
    </Panel>
  );
}

/** % de espaço livre do aparelho: verde acima de 50%, amarelo abaixo, vermelho abaixo de 30%. */
function Livre({ pct }: { pct?: number }) {
  if (pct === undefined) return <span className="row-sub livre">Livre: sem dado</span>;
  const cls = pct < 30 ? 'red' : pct < 50 ? 'yellow' : 'green';
  return <span className={'row-sub livre ' + cls}>Livre: {pct}%</span>;
}

/* ---------- Pasta ---------- */

function FolderForm({
  sync,
  folder,
  offer,
  onDone,
}: {
  sync: ReturnType<typeof useSync>;
  folder?: FolderCfg;
  offer?: { id: string; label: string; from: string[] };
  onDone: () => void;
}) {
  const { s, others } = sync;
  const root = s.info?.storageRoot ?? '/storage/emulated/0';
  const isNew = !folder;
  const [label, setLabel] = useState(folder?.label ?? offer?.label ?? '');
  const [id, setId] = useState(folder?.id ?? offer?.id ?? newFolderId());
  const [path, setPath] = useState(folder?.path ?? (offer ? `${root}/Documents/${offer.label}` : ''));
  const [type, setType] = useState<FolderType>((folder?.type as FolderType) ?? 'sendreceive');
  const [devs, setDevs] = useState<string[]>(
    folder ? folder.devices.map((d) => d.deviceID).filter((x) => x !== s.myId) : offer?.from ?? [],
  );
  const [picking, setPicking] = useState(false);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  // Lixeira: desligada por padrão (como o Syncthing). 0 dias = guarda para sempre.
  const [trash, setTrash] = useState(trashDays(folder) !== null);
  const [days, setDays] = useState(String(trashDays(folder) ?? 0));

  if (picking) return <FolderPicker start={path || root} root={root} onPick={(p) => { setPath(p); setPicking(false); }} onCancel={() => setPicking(false)} />;

  const save = async () => {
    setErr('');
    if (!label.trim()) return setErr('Dê um nome à pasta.');
    if (!path) return setErr('Escolha onde a pasta fica.');
    const d = parseInt(days || '0', 10);
    if (trash && (!Number.isFinite(d) || d < 0)) return setErr('Dias da lixeira: use 0 ou mais.');
    const keepDays = trash ? d : null;
    try {
      if (isNew) {
        if (s.folders.some((f) => f.id === id.trim())) return setErr('Já existe uma pasta com esse ID.');
        await api.addFolder({ id: id.trim(), label, path, type, devices: [s.myId, ...devs], trash: keepDays });
      } else {
        const keep = folder.devices.filter((d) => d.deviceID === s.myId || devs.includes(d.deviceID));
        const add = devs.filter((d) => !folder.devices.some((x) => x.deviceID === d)).map((deviceID) => ({ deviceID, introducedBy: '', encryptionPassword: '' }));
        await api.saveFolder(withTrash({ ...folder, label: label.trim(), type, devices: [...keep, ...add] }, keepDays));
      }
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const st = folder ? s.status[folder.id] : undefined;

  return (
    <Panel title={isNew ? (offer ? 'Aceitar pasta' : 'Nova pasta') : label || id} onBack={onDone}>
      <Field label="Nome">
        <input className="input" data-nav value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex.: Fotos Jairon" />
      </Field>
      <Field label="ID da pasta (igual em todos os aparelhos)">
        <input
          className="input mono"
          data-nav
          value={id}
          disabled={!isNew || !!offer}
          onChange={(e) => setId(e.target.value)}
        />
      </Field>
      <Field label="Onde fica neste aparelho">
        {isNew ? (
          <button className="input pick" data-nav onClick={() => setPicking(true)}>
            {path || 'Escolher pasta…'}
          </button>
        ) : (
          <div className="input static">{path}</div>
        )}
      </Field>

      <Field label="Tipo">
        <div className="seg">
          {FOLDER_TYPES.map((t) => (
            <button key={t.id} data-nav className={'seg-btn' + (type === t.id ? ' on' : '')} onClick={() => setType(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="row-sub">{FOLDER_TYPES.find((t) => t.id === type)?.hint}</div>
      </Field>

      <Field label="Lixeira">
        <div className="seg">
          <button data-nav className={'seg-btn' + (!trash ? ' on' : '')} onClick={() => setTrash(false)}>Desligada</button>
          <button data-nav className={'seg-btn' + (trash ? ' on' : '')} onClick={() => setTrash(true)}>Ligada</button>
        </div>
        {trash ? (
          <>
            <input className="input" data-nav inputMode="numeric" aria-label="Dias guardados" title="Dias guardados (0 = para sempre)" value={days} onChange={(e) => setDays(e.target.value.replace(/[^0-9]/g, ''))} placeholder="0" />
            <div className="row-sub">
              {days === '' || days === '0' ? 'Guarda para sempre (0 dias).' : `Guarda por ${days} dias.`} O que outro aparelho apagar ou trocar fica na pasta escondida .stversions, dentro desta pasta.
            </div>
          </>
        ) : (
          <div className="row-sub">O que outro aparelho apagar some daqui também.</div>
        )}
      </Field>

      <Field label="Compartilhar com">
        {!others.length && <div className="row-sub">Nenhum aparelho ainda. Adicione em Aparelhos.</div>}
        {others.map((d) => {
          const on = devs.includes(d.deviceID);
          return (
            <button key={d.deviceID} className="check" data-nav onClick={() => setDevs(on ? devs.filter((x) => x !== d.deviceID) : [...devs, d.deviceID])}>
              <span className={'box' + (on ? ' on' : '')}>{on ? '✓' : ''}</span>
              {d.name || d.deviceID.slice(0, 7)}
            </button>
          );
        })}
      </Field>

      {st && (
        <div className="row-sub pad">
          {stateLabel(st, folder!.paused)} · {st.localFiles} de {st.globalFiles} arquivos · {formatBytes(st.localBytes)}
          {st.error ? ` · ${st.error}` : ''}
        </div>
      )}
      {err && <div className="warn">{err}</div>}

      <div className="btns">
        <button className="btn" data-nav onClick={save}>
          Salvar
        </button>
        {!isNew && (
          <button className="btn ghost" data-nav onClick={() => api.scan(folder.id).then(onDone)}>
            Verificar agora
          </button>
        )}
      </div>
      {!isNew && (
        <button
          className={'text-btn danger'}
          data-nav
          onClick={async () => {
            if (!confirm) return setConfirm(true);
            await api.removeFolder(folder.id);
            onDone();
          }}
        >
          {confirm ? 'Toque de novo: parar de sincronizar (os arquivos ficam)' : 'Remover pasta'}
        </button>
      )}
    </Panel>
  );
}

function FolderPicker({ start, root, onPick, onCancel }: { start: string; root: string; onPick: (p: string) => void; onCancel: () => void }) {
  const [cur, setCur] = useState(start.replace(/\/$/, '') || '/');
  const [kids, setKids] = useState<string[]>([]);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    api.browse(cur).then(setKids).catch(() => setKids([]));
  }, [cur]);

  // No PC dá para ir até a raiz (/): outros discos ficam em /mnt e /media
  const top = isDesktop ? '/' : root;
  const parent = cur.slice(0, cur.lastIndexOf('/')) || '/';
  const up = cur !== top && cur.length > top.length ? (isDesktop ? parent : parent.length >= root.length ? parent : root) : null;
  const quick: { label: string; path: string }[] = isDesktop
    ? [
        { label: 'Pasta pessoal', path: root },
        { label: 'Outros discos (/mnt)', path: '/mnt' },
        { label: 'Pendrives (/media)', path: '/media' },
      ]
    : ['DCIM/Camera', 'Documents', 'Download', 'Pictures'].map((q) => ({ label: q, path: `${root}/${q}` }));
  const name = (p: string) => p.replace(/\/$/, '').split('/').pop();
  const join = (a: string, b: string) => (a === '/' ? '/' + b : `${a}/${b}`);
  const pickNative = async () => {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const r = await open({ directory: true, multiple: false, defaultPath: cur, title: 'Pasta para sincronizar' });
      if (typeof r === 'string' && r) onPick(r);
    } catch {
      /* fica no seletor do Estoa */
    }
  };

  return (
    <Panel title="Escolher pasta" onBack={onCancel} back="Cancelar">
      <div className="chips">
        {quick.map((q) => (
          <button key={q.path} className="chip" data-nav onClick={() => setCur(q.path)}>
            {q.label}
          </button>
        ))}
        {isDesktop && (
          <button className="chip" data-nav onClick={pickNative}>
            Abrir janela de pastas do PC
          </button>
        )}
      </div>
      <div className="row-sub mono pad">{cur}</div>
      {up && (
        <button className="row" data-nav onClick={() => setCur(up)}>
          <span className="row-title">↑ Voltar uma pasta</span>
        </button>
      )}
      {kids.map((k) => (
        <button key={k} className="row" data-nav onClick={() => setCur(k.replace(/\/$/, '') || '/')}>
          <span className="row-title">{name(k)}</span>
        </button>
      ))}
      {!kids.length && <div className="row-sub pad">Sem subpastas.</div>}
      <Field label="Ou criar uma pasta nova aqui">
        <input className="input" data-nav value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nome da pasta nova" />
      </Field>
      <div className="btns">
        <button className="btn" data-nav onClick={() => onPick(newName.trim() ? join(cur, newName.trim()) : cur)}>
          {newName.trim() ? 'Criar e usar' : 'Usar esta pasta'}
        </button>
      </div>
    </Panel>
  );
}

/* ---------- Aparelho ---------- */

function DeviceForm({
  sync,
  device,
  prefill,
  onDone,
}: {
  sync: ReturnType<typeof useSync>;
  device?: DeviceCfg;
  prefill?: { id: string; name: string };
  onDone: () => void;
}) {
  const { s } = sync;
  const [id, setId] = useState(device?.deviceID ?? prefill?.id ?? '');
  const [name, setName] = useState(device?.name ?? prefill?.name ?? '');
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const c = device ? s.connections[device.deviceID] : undefined;

  const save = async () => {
    setErr('');
    try {
      if (device) {
        await api.saveDevice({ ...device, name: name.trim() });
      } else {
        const norm = await api.checkDeviceId(id);
        if (norm === s.myId) return setErr('Esse é o ID deste aparelho.');
        if (s.devices.some((d) => d.deviceID === norm)) return setErr('Esse aparelho já está na lista.');
        await api.addDevice(norm, name || norm.slice(0, 7));
      }
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Panel title={device ? device.name || 'Aparelho' : 'Adicionar aparelho'} onBack={onDone}>
      <Field label="ID do aparelho">
        {device ? (
          <div className="input static mono small">{device.deviceID}</div>
        ) : (
          <>
            <textarea className="input mono small" data-nav rows={3} value={id} onChange={(e) => setId(e.target.value)} placeholder="Cole o ID ou leia o QR" />
<button
              className="btn ghost"
              data-nav
              onClick={async () => {
                try {
                  const r = await Sync.scan();
                  if (r.text) setId(r.text.trim());
                } catch (e) {
                  setErr((e as Error).message ?? String(e));
                }
              }}
            >
              {isDesktop ? 'Ler QR de uma imagem' : 'Ler QR'}
            </button>
          </>
        )}
      </Field>
      <Field label="Nome">
        <input className="input" data-nav value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Note 11, PC" />
      </Field>
      {device && (
        <div className="row-sub pad">
          {c?.connected ? `Conectado por ${c.address} · ${c.clientVersion}` : 'Fora de alcance agora'}
        </div>
      )}
      {err && <div className="warn">{err}</div>}
      <div className="btns">
        <button className="btn" data-nav onClick={save}>
          {device ? 'Salvar' : 'Adicionar'}
        </button>
      </div>
      {!device && (
        <div className="row-sub pad">Depois, no outro aparelho, aceite este aqui (o ID dele está em Este aparelho).</div>
      )}
      {device && (
        <button
          className="text-btn danger"
          data-nav
          onClick={async () => {
            if (!confirm) return setConfirm(true);
            await api.removeDevice(device.deviceID);
            onDone();
          }}
        >
          {confirm ? 'Toque de novo para remover' : 'Remover aparelho'}
        </button>
      )}
    </Panel>
  );
}

function MyId({ id, onDone }: { id: string; onDone: () => void }) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    if (id) Sync.qr({ text: id }).then((r) => setQr(r.dataUrl)).catch(() => {});
  }, [id]);
  return (
    <Panel title="Este aparelho" onBack={onDone}>
      <div className="qr">{qr ? <img src={qr} alt="QR do ID" /> : <div className="row-sub">Gerando QR…</div>}</div>
      <div className="mono id-text">{id}</div>
      <div className="btns center">
        <button className="btn ghost" data-nav onClick={() => navigator.clipboard?.writeText(id)}>
          Copiar ID
        </button>
      </div>
      <div className="row-sub pad center">{isDesktop ? 'No celular: Arquivos → Adicionar aparelho → Ler QR.' : 'No outro aparelho: Adicionar aparelho → Ler QR.'}</div>
    </Panel>
  );
}

/* ---------- Mais opções ---------- */

function More({ sync, onDone, onLog }: { sync: ReturnType<typeof useSync>; onDone: () => void; onLog: () => void }) {
  const root = sync.s.info?.storageRoot ?? '/storage/emulated/0';
  const [imp, setImp] = useState(`${root}/backups/syncthing/config.zip`);
  const [pw, setPw] = useState('');
  const [exp, setExp] = useState(`${root}/backups/estoa`);
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(false);

  return (
    <Panel title="Mais opções" onBack={onDone}>
      {!isDesktop && (
      <div className="card">
        <div className="row-title">Trazer o aparelho do Syncthing-Fork</div>
        <div className="row-sub">
          Mesmo ID e mesmas pastas, sem parear de novo. No Fork: Configurações → Importação e exportação → Exportar
          configuração. Depois desligue o Fork. A identidade atual do Estoa é apagada.
        </div>
        <input className="input mono small" data-nav value={imp} onChange={(e) => setImp(e.target.value)} />
        <input
          className="input"
          data-nav
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="Senha da exportação (se tiver)"
        />
        <button
          className="btn"
          data-nav
          onClick={async () => {
            if (!confirm) {
              setConfirm(true);
              return;
            }
            setMsg('Importando…');
            try {
              await Sync.importIdentity({ path: imp.trim(), password: pw });
              setPw('');
              setMsg('Pronto. O Estoa agora usa o ID do Fork.');
            } catch (e) {
              setMsg((e as Error).message);
            }
            setConfirm(false);
          }}
        >
          {confirm ? 'Toque de novo para importar' : 'Importar'}
        </button>
      </div>
      )}

      <div className="card">
        <div className="row-title">Guardar a identidade do Estoa</div>
        <div className="row-sub">Copia o ID e a configuração para uma pasta. Guarde fora {isDesktop ? 'do PC' : 'do celular'}.</div>
        <input className="input mono small" data-nav value={exp} onChange={(e) => setExp(e.target.value)} />
        <button
          className="btn ghost"
          data-nav
          onClick={async () => {
            try {
              const r = await Sync.exportIdentity({ path: exp.trim() });
              setMsg(`Salvo em ${r.path}`);
            } catch (e) {
              setMsg((e as Error).message);
            }
          }}
        >
          Exportar
        </button>
      </div>

      {msg && <div className="warn">{msg}</div>}

      <button className="row" data-nav onClick={onLog}>
        <span className="row-title">Registro do motor</span>
      </button>
      <div className="row-sub pad">Motor {sync.s.version || '—'} · interface local em 127.0.0.1:8385</div>
    </Panel>
  );
}

function Log({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState('');
  useEffect(() => {
    const load = () => Sync.log().then((r) => setText(r.text));
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);
  return (
    <Panel title="Registro" onBack={onDone}>
      <pre className="log">{text || 'Vazio.'}</pre>
    </Panel>
  );
}

/* ---------- Peças ---------- */

function Panel({ title, onBack, back = 'Voltar', children }: { title: string; onBack: () => void; back?: string; children: ReactNode }) {
  return (
    <div className="panel">
      <div className="panel-head">
        <div className="panel-title">{title}</div>
        <button className="text-btn" data-nav autoFocus onClick={onBack}>
          {back}
        </button>
      </div>
      <div className="sync-body">{children}</div>
    </div>
  );
}

function Section({ title, add }: { title: string; add?: () => void }) {
  return (
    <div className="section">
      <span>{title}</span>
      {add && (
        <button className="icon-btn small" data-nav aria-label={`Adicionar em ${title}`} onClick={add}>
          +
        </button>
      )}
    </div>
  );
}

function Toggle({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="toggle" data-nav role="switch" aria-checked={value} onClick={() => onChange(!value)}>
      <span className="row-main">
        <span className="row-title">{label}</span>
        {sub && <span className="row-sub">{sub}</span>}
      </span>
      <span className={'switch' + (value ? ' on' : '')} />
    </button>
  );
}

function Action({ text, btn, onClick }: { text: string; btn: string; onClick: () => void }) {
  return (
    <div className="card action">
      <span className="row-sub">{text}</span>
      <button className="btn" data-nav onClick={onClick}>
        {btn}
      </button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <div className="field-label">{label}</div>
      {children}
    </div>
  );
}
