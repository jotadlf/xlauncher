import { Messages, type ImageRef } from '../../native/messages';

/** Imagens e fotos de perfil já lidas do banco criptografado (só na memória). */
export const imgCache = new Map<string, string>();

export async function loadImage(im: ImageRef): Promise<string | null> {
  const hit = imgCache.get(im.id);
  if (hit) return hit;
  try {
    const r = await Messages.image(im);
    if (r.ready && r.dataUrl) {
      imgCache.set(im.id, r.dataUrl);
      return r.dataUrl;
    }
  } catch {
    /* ainda não chegou */
  }
  return null;
}
