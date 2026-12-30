/**
 * Pastas (pedido dele em 30/12): valem nos dois modos, tela inicial e grade
 * simples. Um item numa pasta sai das listas (grade, barra, gaveta do Estoa) e
 * a pasta fica no lugar dele. Nada se perde ao trocar de modo: as pastas e as
 * duas ordens ficam guardadas separadas.
 */
import type { Prefs } from '../store';

export type Folders = NonNullable<Prefs['folders']>;

export const isFolder = (id: string) => id.startsWith('f:');

export function folderOf(p: Prefs, id: string): string | null {
  for (const [fid, f] of Object.entries(p.folders ?? {})) if (f.items.includes(id)) return fid;
  return null;
}

/** Todos os itens dentro de alguma pasta. */
export function inFolders(p: Prefs): Set<string> {
  const s = new Set<string>();
  for (const f of Object.values(p.folders ?? {})) f.items.forEach((x) => s.add(x));
  return s;
}

/** Troca `id` por `fid` numa lista (se a pasta ainda não está nela); senão só tira `id`. */
function swapIn(list: string[] | undefined, id: string, fid: string): string[] | undefined {
  if (!list) return list;
  const i = list.indexOf(id);
  if (i < 0) return list;
  const n = list.filter((x) => x !== id);
  if (!n.includes(fid)) n.splice(i, 0, fid);
  return n;
}

function withoutId(p: Prefs, id: string): Prefs {
  const folders: Folders = {};
  for (const [fid, f] of Object.entries(p.folders ?? {})) folders[fid] = { ...f, items: f.items.filter((x) => x !== id) };
  return { ...p, folders };
}

/** Põe `id` numa pasta (nova, com `name`, ou existente `fid`). */
export function putInFolder(p: Prefs, id: string, target: { fid: string } | { name: string }): Prefs {
  const fid = 'fid' in target ? target.fid : 'f:' + Date.now().toString(36);
  const old = folderOf(p, id);
  let n = withoutId(p, id);
  const folders: Folders = { ...(n.folders ?? {}) };
  const f = folders[fid] ?? { name: ('name' in target ? target.name : '') || 'Pasta', items: [] };
  folders[fid] = { ...f, items: [...f.items, id] };
  n = { ...n, folders };
  // Onde o item estava (grade, barra, gaveta do Estoa, grade simples), a pasta entra no lugar.
  if (n.home) {
    const inDock = n.home.dock.includes(id);
    const top = swapIn(n.home.top, id, fid)!;
    const dock = n.home.dock.filter((x) => x !== id);
    if (inDock && !top.includes(fid)) top.push(fid);
    n = { ...n, home: { top, dock, off: n.home.off.filter((x) => x !== id) } };
  }
  if (n.grid) n = { ...n, grid: swapIn(n.grid, id, fid) };
  // Pasta nova vinda da gaveta: aparece no fim da grade
  if (n.home && !n.home.top.includes(fid) && !n.home.dock.includes(fid)) n = { ...n, home: { ...n.home, top: [...n.home.top, fid] } };
  if (n.grid && !n.grid.includes(fid)) n = { ...n, grid: [...n.grid, fid] };
  return old && old !== fid ? cleanEmpty(n, old) : n;
}

/** Tira `id` da pasta: volta logo depois da pasta, nas listas onde ela está. */
export function takeOut(p: Prefs, fid: string, id: string): Prefs {
  let n = withoutId(p, id);
  const after = (list?: string[]) => {
    if (!list) return list;
    const i = list.indexOf(fid);
    if (i < 0) return list;
    const c = [...list];
    c.splice(i + 1, 0, id);
    return c;
  };
  if (n.home) n = { ...n, home: { ...n.home, top: after(n.home.top)! } };
  if (n.grid) n = { ...n, grid: after(n.grid) };
  return cleanEmpty(n, fid);
}

/** Pasta vazia some das listas. */
function cleanEmpty(p: Prefs, fid: string): Prefs {
  const f = p.folders?.[fid];
  if (f && f.items.length) return p;
  const folders = { ...(p.folders ?? {}) };
  delete folders[fid];
  const drop = (l?: string[]) => l?.filter((x) => x !== fid);
  return {
    ...p,
    folders,
    home: p.home ? { top: drop(p.home.top)!, dock: drop(p.home.dock)!, off: drop(p.home.off)! } : p.home,
    grid: drop(p.grid),
  };
}

export function renameFolder(p: Prefs, fid: string, name: string): Prefs {
  const f = p.folders?.[fid];
  if (!f) return p;
  return { ...p, folders: { ...p.folders, [fid]: { ...f, name: name.trim() || 'Pasta' } } };
}

/** Desfaz a pasta: os itens voltam para o lugar dela, em ordem. */
export function dissolve(p: Prefs, fid: string): Prefs {
  const f = p.folders?.[fid];
  if (!f) return p;
  const spread = (list?: string[]) => {
    if (!list) return list;
    const i = list.indexOf(fid);
    if (i < 0) return list;
    const c = [...list];
    c.splice(i, 1, ...f.items.filter((x) => !c.includes(x)));
    return c;
  };
  const folders = { ...p.folders };
  delete folders[fid];
  return { ...p, folders, home: p.home ? { ...p.home, top: spread(p.home.top)! } : p.home, grid: spread(p.grid) };
}
