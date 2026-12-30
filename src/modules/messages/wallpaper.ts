import './messages.css';
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Launcher } from '../../native/launcher';

/** Papéis de parede (Chat Seguro e tela inicial): só CSS, nada baixado, nada sai do aparelho. */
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

export type WallId = (typeof WALLS)[number]['id'] | 'foto';
export type WallTarget = 'chat' | 'home';

const KEY: Record<WallTarget, string> = { chat: 'estoa.msg.papel', home: 'estoa.home.papel' };
const FOTO: Record<WallTarget, string> = { chat: 'estoa.msg.papel.foto', home: 'estoa.home.papel.foto' };
const EV = 'estoamsgpapel';

export interface Wall {
  id: WallId;
  /** Foto da galeria: endereço da cópia guardada no app. */
  url?: string;
}

export function getWall(target: WallTarget = 'chat'): Wall {
  try {
    const v = localStorage.getItem(KEY[target]);
    if (v === 'foto') {
      const f = localStorage.getItem(FOTO[target]);
      if (f) {
        const { path, t } = JSON.parse(f) as { path: string; t: number };
        return { id: 'foto', url: Capacitor.convertFileSrc(path) + '?t=' + t };
      }
    }
    if (v && WALLS.some((w) => w.id === v)) return { id: v as WallId };
  } catch {
    /* sem armazenamento */
  }
  return { id: 'estoa' };
}

export function setWall(id: WallId, target: WallTarget = 'chat') {
  try {
    localStorage.setItem(KEY[target], id);
    if (id !== 'foto') {
      localStorage.removeItem(FOTO[target]);
      Launcher.removeWallpaper?.({ target }).catch(() => {});
    }
  } catch {
    /* sem armazenamento */
  }
  window.dispatchEvent(new Event(EV));
}

/** Escolhe uma foto da galeria (só no celular). */
export const canPickPhoto = () => Capacitor.isNativePlatform() && !!Launcher.pickWallpaper;

export async function pickPhoto(target: WallTarget): Promise<boolean> {
  const r = await Launcher.pickWallpaper!({ target });
  if (r.cancelled || !r.path) return false;
  localStorage.setItem(FOTO[target], JSON.stringify({ path: r.path, t: r.t ?? Date.now() }));
  localStorage.setItem(KEY[target], 'foto');
  window.dispatchEvent(new Event(EV));
  return true;
}

/** Classe e estilo para o fundo. */
export function wallProps(w: Wall): { className: string; style?: Record<string, string> } {
  return w.id === 'foto' && w.url
    ? { className: 'wall wall-foto', style: { '--wall-img': `url("${w.url}")` } }
    : { className: 'wall wall-' + (w.id === 'foto' ? 'estoa' : w.id) };
}

export function useWall(target: WallTarget = 'chat'): Wall {
  const [w, setW] = useState<Wall>(() => getWall(target));
  useEffect(() => {
    const on = () => setW(getWall(target));
    window.addEventListener(EV, on);
    return () => window.removeEventListener(EV, on);
  }, [target]);
  return w;
}
