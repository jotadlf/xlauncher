/**
 * Segurar e arrastar para mudar a ordem dos ícones.
 *
 * - Toque rápido: abre normalmente (o clique segue).
 * - Segurar e soltar sem mexer: onLongPress (no celular abre o menu do app).
 * - Segurar e arrastar: o ícone segue o dedo; passar por cima de outro
 *   ícone do mesmo grupo chama onMove; soltar sobre uma área
 *   [data-drop-zone] chama onDrop.
 */
import { useEffect, useRef } from 'react';

const HOLD_MS = 380;
const SLOP = 10; // px que o dedo pode mexer antes do "segurar" valer

let busyUntil = 0;
let pressing = false;

/** Verdadeiro enquanto um toque longo/arraste está acontecendo (ou acabou agora). */
export function sortBusy() {
  return pressing || Date.now() < busyUntil;
}

export interface SortHandlers {
  /** Arrastou `id` por cima de `overId` (mesmo grupo). */
  onMove?: (id: string, overId: string) => void;
  /** Arrastou `id` para uma parte vazia de uma lista [data-sort-list] do mesmo grupo. */
  onEnterList?: (id: string, list: string) => void;
  /** Soltou `id` numa área [data-drop-zone]. */
  onDrop?: (id: string, zone: string) => void;
  /** Segurou e soltou sem arrastar. */
  onLongPress?: (id: string) => void;
  /** Arraste começou/terminou (para mostrar as áreas de soltar). */
  onDragChange?: (id: string | null) => void;
  /** Fim do arraste com a ordem mudada (hora de salvar). */
  onCommit?: () => void;
}

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  while (el) {
    const s = getComputedStyle(el).overflowY;
    if ((s === 'auto' || s === 'scroll') && el.scrollHeight > el.clientHeight) return el;
    el = el.parentElement;
  }
  return null;
}

/**
 * Liga o arraste a uma lista. Devolve `bind(id)`, que dá as props
 * para espalhar no elemento de cada ícone.
 */
export interface SortBind {
  'data-sort-id': string;
  'data-sort-group': string;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onClickCapture: (e: React.MouseEvent) => void;
  /** Presente no ícone que está sendo arrastado (fica apagado no lugar). */
  'data-dragging'?: string;
}

export function useSortable(group: string, h: SortHandlers, enabled = true): (id: string) => SortBind {
  const hr = useRef(h);
  hr.current = h;
  const gr = useRef(group);
  gr.current = group;
  const api = useRef<ReturnType<typeof makeSorter> | null>(null);
  if (!api.current) api.current = makeSorter(hr, gr);
  const a = api.current;
  useEffect(() => () => a.end(true), [a]);
  return (id: string) => ({
    'data-sort-id': id,
    'data-sort-group': group,
    'data-dragging': a.draggingId() === id ? '' : undefined,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (enabled && e.button === 0) a.down(id, e);
    },
    // O clique que vem depois de um arraste não abre o app.
    onClickCapture: (e: React.MouseEvent) => {
      if (Date.now() < busyUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  });
}

/** Estado e ouvintes de um arraste (criados uma vez por lista). */
function makeSorter(hr: { current: SortHandlers }, gr: { current: string }) {

  const st: { current: {
    id: string;
    el: HTMLElement;
    pid: number;
    x0: number;
    y0: number;
    x: number;
    y: number;
    timer: number;
    dragging: boolean;
    moved: boolean;
    changed: boolean;
    ghost?: HTMLElement;
    gx: number;
    gy: number;
    scroller: HTMLElement | null;
    raf: number;
    touch: boolean;
  } | null } = { current: null };

  const end = (cancel: boolean) => {
    const s = st.current;
    st.current = null;
    if (!s) return;
    clearTimeout(s.timer);
    cancelAnimationFrame(s.raf);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    window.removeEventListener('touchmove', blockTouch);
    s.el.removeEventListener('touchmove', onElTouchMove);
    s.el.removeEventListener('touchend', onElTouchEnd);
    s.el.removeEventListener('touchcancel', onElTouchCancel);
    pressing = false;
    if (!s.dragging) return;
    busyUntil = Date.now() + 400;
    s.ghost?.remove();
    document.body.classList.remove('sorting-active');
    const hh = hr.current;
    if (!cancel) {
      if (!s.moved) {
        hh.onLongPress?.(s.id);
      } else {
        const zoneEl = zoneAt(s.x, s.y);
        if (zoneEl) hh.onDrop?.(s.id, zoneEl.dataset.dropZone!);
        else if (s.changed) hh.onCommit?.();
      }
    } else if (s.changed) {
      hh.onCommit?.();
    }
    document.querySelectorAll('.drop-zone.over').forEach((z) => z.classList.remove('over'));
    hh.onDragChange?.(null);
  };

  const zoneAt = (x: number, y: number) =>
    (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-drop-zone]') ?? null;

  const startDrag = () => {
    const s = st.current;
    if (!s) return;
    s.dragging = true;
    navigator.vibrate?.(15);
    const r = s.el.getBoundingClientRect();
    const g = s.el.cloneNode(true) as HTMLElement;
    g.classList.add('sort-ghost');
    g.removeAttribute('data-sort-id');
    g.removeAttribute('data-nav');
    Object.assign(g.style, {
      position: 'fixed',
      left: r.left + 'px',
      top: r.top + 'px',
      width: r.width + 'px',
      height: r.height + 'px',
      margin: '0',
      pointerEvents: 'none',
      zIndex: '9999',
    });
    s.gx = r.left - s.x0;
    s.gy = r.top - s.y0;
    document.body.appendChild(g);
    s.ghost = g;
    document.body.classList.add('sorting-active');
    s.scroller = scrollParent(s.el.parentElement);
    hr.current.onDragChange?.(s.id);
    const tick = () => {
      const c = st.current;
      if (!c || !c.dragging) return;
      const sc = c.scroller;
      if (sc) {
        const b = sc.getBoundingClientRect();
        if (c.x >= b.left && c.x <= b.right) {
          if (c.y > b.top && c.y < b.top + 56) sc.scrollTop -= 10;
          else if (c.y < b.bottom && c.y > b.bottom - 56) sc.scrollTop += 10;
        }
      }
      c.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (st.current && e.pointerId === st.current.pid) moveTo(e.clientX, e.clientY);
  };

  const moveTo = (x: number, y: number) => {
    const s = st.current;
    if (!s) return;
    s.x = x;
    s.y = y;
    if (!s.dragging) {
      if (Math.hypot(s.x - s.x0, s.y - s.y0) > SLOP) end(true); // é rolagem, não segurar
      return;
    }
    if (Math.hypot(s.x - s.x0, s.y - s.y0) > SLOP) s.moved = true;
    s.ghost!.style.transform = `translate(${s.x - s.x0}px, ${s.y - s.y0}px) scale(1.08)`;
    const zone = zoneAt(s.x, s.y);
    document.querySelectorAll('.drop-zone').forEach((z) => z.classList.toggle('over', z === zone));
    if (zone) return;
    const under = document.elementFromPoint(s.x, s.y) as HTMLElement | null;
    const g = gr.current;
    const over = under?.closest<HTMLElement>(`[data-sort-id][data-sort-group="${g}"]`);
    const overId = over?.dataset.sortId;
    if (overId) {
      if (overId !== s.id) {
        s.changed = true;
        hr.current.onMove?.(s.id, overId);
      }
      return;
    }
    const list = under?.closest<HTMLElement>(`[data-sort-list][data-sort-group="${g}"]`)?.dataset.sortList;
    if (list && hr.current.onEnterList) {
      s.changed = true;
      hr.current.onEnterList(s.id, list);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (st.current && e.pointerId === st.current.pid) end(false);
  };
  const onPointerCancel = (e: PointerEvent) => {
    const s = st.current;
    if (!s || e.pointerId !== s.pid) return;
    // No toque, quando o ícone troca de lista o elemento é recriado e o navegador
    // cancela o ponteiro; os eventos de toque continuam no elemento antigo.
    if (s.touch && s.dragging) return;
    end(true);
  };
  // Eventos de toque ficam presos ao elemento onde o dedo encostou, mesmo se ele
  // sair da tela (troca de lista). Por eles o arraste continua até soltar.
  const onElTouchMove = (e: TouchEvent) => {
    const s = st.current;
    if (!s) return;
    if (s.dragging) e.preventDefault();
    const t = e.touches[0];
    if (t) moveTo(t.clientX, t.clientY);
  };
  const onElTouchEnd = () => end(false);
  const onElTouchCancel = () => end(true);
  // Durante o arraste, o dedo não rola a tela.
  const blockTouch = (e: TouchEvent) => {
    if (st.current?.dragging) e.preventDefault();
  };

  const down = (id: string, e: React.PointerEvent<HTMLElement>) => {
    if (st.current) return;
    st.current = {
      id,
      el: e.currentTarget,
      pid: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      x: e.clientX,
      y: e.clientY,
      timer: window.setTimeout(startDrag, HOLD_MS),
      dragging: false,
      moved: false,
      changed: false,
      gx: 0,
      gy: 0,
      scroller: null,
      raf: 0,
      touch: e.pointerType === 'touch',
    };
    if (e.pointerType !== 'mouse') pressing = true;
    if (e.pointerType === 'touch') {
      const el = e.currentTarget;
      el.addEventListener('touchmove', onElTouchMove, { passive: false });
      el.addEventListener('touchend', onElTouchEnd);
      el.addEventListener('touchcancel', onElTouchCancel);
    }
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('touchmove', blockTouch, { passive: false });
  };

  const draggingId = () => (st.current?.dragging ? st.current.id : null);

  return { down, end, draggingId };
}

/** Move `id` para a posição de `overId` numa lista de ids. */
export function moveInList(list: string[], id: string, overId: string) {
  const from = list.indexOf(id);
  const to = list.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return list;
  const n = list.slice();
  n.splice(from, 1);
  n.splice(to, 0, id);
  return n;
}

/** Ordena `items` pela lista salva; os que não estão nela vão para o fim, na ordem original. */
export function applyOrder<T>(items: T[], key: (t: T) => string, order: string[] | undefined) {
  if (!order?.length) return items;
  const pos = new Map(order.map((k, i) => [k, i]));
  return items
    .map((t, i) => ({ t, i, p: pos.get(key(t)) }))
    .sort((a, b) => (a.p ?? order.length + a.i) - (b.p ?? order.length + b.i))
    .map((x) => x.t);
}
