import { useCallback, useEffect, useState } from 'react';
import { Library, type LibrarySource } from '../../native/library';
import { bytes } from './format';

/** Onde a Biblioteca procura arquivos ZIM. */
export function Sources({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<LibrarySource[]>([]);
  const [appDir, setAppDir] = useState('');
  const [free, setFree] = useState(0);

  const load = useCallback(async () => {
    const r = await Library.sources();
    setList(r.sources);
    setAppDir(r.appDir);
    setFree(r.free);
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="panel lib">
      <div className="panel-head">
        <div className="panel-title">Pastas da Biblioteca</div>
        <button className="text-btn" data-nav autoFocus onClick={onClose}>Pronto</button>
      </div>
      <div className="lib-body">
        <p className="lib-hint">
          Escolha a pasta onde estão seus arquivos .zim (por exemplo a pasta Download ou o cartão SD).
          O Estoa lê as subpastas também e só tem acesso ao que você escolher.
        </p>
        <div className="lib-actions">
          <button className="lib-cta" data-nav onClick={async () => { await Library.addFolder(); load(); }}>Adicionar pasta</button>
          <button className="lib-cta ghost" data-nav onClick={async () => { await Library.addFile(); load(); }}>Adicionar um arquivo</button>
        </div>
        <div className="lib-list">
          {list.map((s) => (
            <div key={s.key} className="lib-row">
              <span className="lib-row-text">
                <span>{s.label}</span>
                <small>{s.type === 'folder' ? 'Pasta' : 'Arquivo'}</small>
              </span>
              <button className="text-btn" data-nav onClick={async () => { await Library.removeSource({ key: s.key }); load(); }}>Remover</button>
            </div>
          ))}
          <div className="lib-row">
            <span className="lib-row-text">
              <span>Baixados pelo Estoa</span>
              <small>{appDir} · {bytes(free)} livres</small>
            </span>
          </div>
        </div>
        <p className="lib-hint">
          Os arquivos baixados pelo catálogo ficam na pasta do Estoa e são apagados se você desinstalar o app.
          Para guardar de vez, copie para uma pasta sua e adicione aqui.
        </p>
      </div>
    </div>
  );
}
