import { useCallback, useEffect, useRef, useState } from 'react';
import { Stock, stockFilesAvailable } from '../../native/stock';
import { Sync } from '../../native/sync';
import { defaultHouse, HOUSE_ID, merge, sameRecords, type House, type Rec, type Records } from './model';

const KEY = 'estoa.estoque.v1';
const DEV_KEY = 'estoa.estoque.device';
export const STOCK_FOLDER_ID = 'estoa-estoque';

/** Identificação curta e fixa deste aparelho (só para o Estoque). */
export function deviceTag() {
  let d = localStorage.getItem(DEV_KEY);
  if (!d || !/^[a-z0-9]{6,16}$/.test(d)) {
    d = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
    localStorage.setItem(DEV_KEY, d);
  }
  return d;
}

function loadLocal(): Records {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const j = JSON.parse(raw);
    return j && typeof j === 'object' && j.records ? (j.records as Records) : {};
  } catch {
    return {};
  }
}

function parseFile(text: string): Records {
  try {
    const j = JSON.parse(text);
    const list: Rec[] = Array.isArray(j?.records) ? j.records : [];
    const out: Records = {};
    for (const r of list) if (r && typeof r.id === 'string') out[r.id] = r;
    return out;
  } catch {
    return {};
  }
}

function serialize(recs: Records, by: string) {
  return JSON.stringify({ app: 'estoa-estoque', v: 1, device: by, savedAt: Date.now(), records: Object.values(recs) });
}

/**
 * Estado do Estoque. Fica no aparelho (localStorage) e, no Android, também em
 * estoque-<aparelho>.json na pasta do Estoque. Cada aparelho só grava o próprio
 * arquivo, então o Syncthing nunca vê dois aparelhos mexendo no mesmo arquivo.
 * Ao ler, junta todos: em cada registro vale a edição mais nova.
 */
export function useStock() {
  const by = useRef(deviceTag()).current;
  const [recs, setRecs] = useState<Records>(() => loadLocal());
  const recsRef = useRef(recs);
  const [lastPeer, setLastPeer] = useState(0);
  const [fileError, setFileError] = useState('');

  const persist = useCallback(
    async (next: Records) => {
      const text = serialize(next, by);
      localStorage.setItem(KEY, text);
      if (!stockFilesAvailable) return;
      try {
        await Stock.write({ name: `estoque-${by}.json`, text });
        setFileError('');
        // pede ao motor para olhar a pasta já (se a pasta existir e ele estiver ligado)
        Sync.api({ method: 'POST', path: `/rest/db/scan?folder=${STOCK_FOLDER_ID}`, timeout: 3000 }).catch(() => {});
      } catch (e) {
        setFileError(String((e as Error)?.message ?? e));
      }
    },
    [by],
  );

  /** Lê os arquivos dos outros aparelhos e junta. */
  const pull = useCallback(async () => {
    if (!stockFilesAvailable) return;
    try {
      const { files } = await Stock.readAll();
      const mine = `estoque-${by}.json`;
      const sets = files.map((f) => parseFile(f.text));
      let peer = 0;
      files.forEach((f, i) => {
        if (f.name === mine) return;
        for (const r of Object.values(sets[i])) if (r.by !== by) peer = Math.max(peer, r.updatedAt);
      });
      if (peer) setLastPeer(peer);
      const cur = recsRef.current;
      const merged = merge(cur, ...sets);
      const mineOnDisk = files.find((f) => f.name === mine);
      if (!sameRecords(merged, cur)) {
        recsRef.current = merged;
        setRecs(merged);
      }
      if (!mineOnDisk || !sameRecords(merged, parseFile(mineOnDisk.text))) await persist(merged);
    } catch (e) {
      setFileError(String((e as Error)?.message ?? e));
    }
  }, [by, persist]);

  useEffect(() => {
    pull();
    const t = setInterval(pull, 5000);
    return () => clearInterval(t);
  }, [pull]);

  /** Grava um registro (novo ou mudado). */
  const put = useCallback(
    (r: Rec) => {
      const next = { ...recsRef.current, [r.id]: { ...r, updatedAt: Math.max(Date.now(), (recsRef.current[r.id]?.updatedAt ?? 0) + 1), by } as Rec };
      recsRef.current = next;
      setRecs(next);
      persist(next);
    },
    [by, persist],
  );

  /** Apagar = marcar como apagado, para o outro aparelho também apagar. */
  const remove = useCallback(
    (id: string) => {
      const cur = recsRef.current[id];
      if (cur) put({ ...cur, deleted: true });
    },
    [put],
  );

  const house = (recs[HOUSE_ID] as House | undefined) ?? defaultHouse(by);

  return { recs, house, put, remove, by, lastPeer, fileError, pull };
}
