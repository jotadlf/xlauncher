import { useEffect, useState } from 'react';

/** Papéis de parede das conversas: só CSS, nada baixado, nada sai do aparelho. */
export const WALLS = [
  { id: 'estoa', name: 'Estoa' },
  { id: 'liso', name: 'Liso' },
  { id: 'noite', name: 'Noite' },
  { id: 'mata', name: 'Mata' },
  { id: 'terra', name: 'Terra' },
  { id: 'cerrado', name: 'Cerrado' },
  { id: 'pontos', name: 'Pontos' },
  { id: 'grade', name: 'Grade' },
  { id: 'ondas', name: 'Ondas' },
] as const;

export type WallId = (typeof WALLS)[number]['id'];

const KEY = 'estoa.msg.papel';
const EV = 'estoamsgpapel';

export function getWall(): WallId {
  try {
    const v = localStorage.getItem(KEY);
    if (v && WALLS.some((w) => w.id === v)) return v as WallId;
  } catch {
    /* sem armazenamento */
  }
  return 'estoa';
}

export function setWall(id: WallId) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* sem armazenamento */
  }
  window.dispatchEvent(new Event(EV));
}

export function useWall(): WallId {
  const [w, setW] = useState<WallId>(getWall);
  useEffect(() => {
    const on = () => setW(getWall());
    window.addEventListener(EV, on);
    return () => window.removeEventListener(EV, on);
  }, []);
  return w;
}
