/**
 * Arrumação da tela inicial: todo ícone é um item igual, em uma de duas
 * listas (grade de cima ou barra de baixo) ou fora delas (fica só na gaveta).
 *
 * Ids: "m:<módulo>" (Bunker), "s:<botão>" (Apps, Opções, Pânico),
 * "a:<pacote>" (app do Android).
 */
import type { Prefs } from '../store';

export interface HomeLayout {
  top: string[];
  dock: string[];
  /** Módulos e botões do Estoa que ele mandou para a gaveta. */
  off: string[];
}

export type ListName = 'top' | 'dock';
export const SYS = ['apps', 'settings', 'panic'] as const;
export const DOCK_MAX = 5;

/** Layout atual; monta o primeiro a partir da arrumação antiga (Bunker + Favoritos + barra fixa). */
export function getLayout(p: Prefs, moduleIds: string[]): HomeLayout {
  const base: HomeLayout = p.home
    ? { top: [...p.home.top], dock: [...p.home.dock], off: [...p.home.off] }
    : {
        top: [
          ...orderBy(moduleIds, p.bunkerOrder).map((id) => 'm:' + id),
          ...p.favorites.map((pkg) => 'a:' + pkg),
        ],
        dock: SYS.map((s) => 's:' + s),
        off: [],
      };
  // Módulo ou botão novo (de uma versão nova) entra no fim da grade.
  const all = new Set([...base.top, ...base.dock, ...base.off, ...Object.values(p.folders ?? {}).flatMap((f) => f.items)]);
  for (const id of moduleIds) if (!all.has('m:' + id)) base.top.push('m:' + id);
  for (const s of SYS) if (!all.has('s:' + s)) base.dock.length < DOCK_MAX ? base.dock.push('s:' + s) : base.top.push('s:' + s);
  // Módulo ou botão que saiu do app some da arrumação (Jogos saiu a pedido dele).
  // Item dentro de uma pasta não aparece solto; pasta que não existe mais some.
  const inF = new Set(Object.values(p.folders ?? {}).flatMap((f) => f.items));
  const known = (id: string) =>
    inF.has(id)
      ? false
      : id.startsWith('f:')
        ? !!p.folders?.[id]
        : id.startsWith('m:') ? moduleIds.includes(id.slice(2)) : id.startsWith('s:') ? (SYS as readonly string[]).includes(id.slice(2)) : true;
  base.top = base.top.filter(known);
  base.dock = base.dock.filter(known);
  base.off = base.off.filter(known);
  return base;
}

function orderBy(ids: string[], order?: string[]) {
  if (!order?.length) return ids;
  const pos = new Map(order.map((k, i) => [k, i]));
  return [...ids].sort((a, b) => (pos.get(a) ?? 999) - (pos.get(b) ?? 999));
}

/** Salva o layout e mantém `favorites` (estrela na gaveta) igual aos apps da tela inicial. */
export function withLayout(p: Prefs, l: HomeLayout): Prefs {
  // App desinstalado continua no layout (some da tela e volta se for reinstalado).
  const inFolders = [...l.top].filter((x) => x.startsWith('f:')).flatMap((f) => p.folders?.[f]?.items ?? []);
  const apps = [...l.top, ...l.dock, ...inFolders].filter((x) => x.startsWith('a:')).map((x) => x.slice(2));
  return { ...p, home: l, favorites: apps };
}

const without = (l: HomeLayout, id: string): HomeLayout => ({
  top: l.top.filter((x) => x !== id),
  dock: l.dock.filter((x) => x !== id),
  off: l.off.filter((x) => x !== id),
});

export const listOf = (l: HomeLayout, id: string): ListName | null =>
  l.top.includes(id) ? 'top' : l.dock.includes(id) ? 'dock' : null;

/** Arrastou `id` por cima de `over`: vai para o lugar dele (mesma lista ou a outra). */
export function moveOver(l: HomeLayout, id: string, over: string): HomeLayout {
  const from = listOf(l, id);
  const to = listOf(l, over);
  if (!to || id === over) return l;
  if (to === 'dock' && from !== 'dock' && l.dock.length >= DOCK_MAX) return l; // barra cheia
  if (to === 'dock' && id.startsWith('f:')) return l; // pasta fica na grade
  // Entra na posição do alvo (andando para frente na mesma lista, fica depois dele).
  const idx = l[to].indexOf(over);
  const n = without(l, id);
  n[to].splice(Math.min(idx, n[to].length), 0, id);
  return n;
}

/** Arrastou `id` para uma área vazia de uma lista: vai para o fim dela. */
export function moveToList(l: HomeLayout, id: string, to: ListName): HomeLayout {
  if (listOf(l, id) === to) return l;
  if (to === 'dock' && (l.dock.length >= DOCK_MAX || id.startsWith('f:'))) return l;
  const n = without(l, id);
  n[to].push(id);
  return n;
}

/** Sobe para a tela inicial (vindo da gaveta): fim da grade de cima. */
export function addToHome(l: HomeLayout, id: string): HomeLayout {
  if (listOf(l, id)) return l;
  const n = without(l, id);
  n.top.push(id);
  return n;
}

/** Desce para a gaveta. */
export function sendToDrawer(l: HomeLayout, id: string): HomeLayout {
  if (id.startsWith('f:')) return l; // pasta não vai para a gaveta (desfaça a pasta antes)
  const n = without(l, id);
  if (!id.startsWith('a:')) n.off.push(id);
  return n;
}
