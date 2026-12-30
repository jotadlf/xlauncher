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
  /** Cópia desfocada (feita uma vez, ao escolher): fundo do vidro fosco sem custo por quadro. */
  blurUrl?: string;
}

export function getWall(target: WallTarget = 'chat'): Wall {
  try {
    const v = localStorage.getItem(KEY[target]);
    if (v === 'foto') {
      const f = localStorage.getItem(FOTO[target]);
      if (f) {
        const { path, t, blur } = JSON.parse(f) as { path: string; t: number; blur?: string };
        return { id: 'foto', url: Capacitor.convertFileSrc(path) + '?t=' + t, blurUrl: blur ? Capacitor.convertFileSrc(blur) + '?t=' + t : undefined };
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
  localStorage.setItem(FOTO[target], JSON.stringify({ path: r.path, t: r.t ?? Date.now(), blur: r.blurPath }));
  localStorage.setItem(KEY[target], 'foto');
  window.dispatchEvent(new Event(EV));
  return true;
}

/** Classe e estilo para o fundo. */
export function wallProps(w: Wall, o?: { blur?: boolean }): { className: string; style?: Record<string, string> } {
  if (w.id === 'foto' && w.url) {
    const blur = o?.blur ? w.blurUrl ?? w.url : undefined;
    return {
      className: 'wall wall-foto' + (o?.blur ? ' wall-blur' : ''),
      style: { '--wall-img': `url("${blur ?? w.url}")`, ...(w.blurUrl ? { '--wall-blur': `url("${w.blurUrl}")` } : {}) },
    };
  }
  return { className: 'wall wall-' + (w.id === 'foto' ? 'estoa' : w.id) + (o?.blur ? ' wall-blur' : '') };
}

// ---------- Efeito vidro (0.2.1): painéis translúcidos, sem desfoque ao vivo ----------
const GLASS = 'estoa.vidro';
const GEV = 'estoavidro';
export function getGlass(): boolean {
  try {
    return localStorage.getItem(GLASS) !== '0';
  } catch {
    return true;
  }
}
export function setGlass(on: boolean) {
  try {
    localStorage.setItem(GLASS, on ? '1' : '0');
  } catch {
    /* sem armazenamento */
  }
  window.dispatchEvent(new Event(GEV));
}
export function useGlass(): boolean {
  const [g, setG] = useState(getGlass);
  useEffect(() => {
    const on = () => setG(getGlass());
    window.addEventListener(GEV, on);
    return () => window.removeEventListener(GEV, on);
  }, []);
  return g;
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
