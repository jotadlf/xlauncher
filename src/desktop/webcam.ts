/**
 * Webcam no PC: ler um QR ou tirar uma foto.
 *
 * Sem webcam (ou sem permissão), quem chama cai no plano B (abrir uma imagem).
 * Nada é gravado em disco: o quadro do QR vai para o núcleo em memória e a foto
 * vai direto para as Mensagens.
 */
import { invoke } from '@tauri-apps/api/core';

/** Tem alguma câmera ligada no PC? */
export async function hasWebcam(): Promise<boolean> {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return false;
    const list = await navigator.mediaDevices.enumerateDevices();
    return list.some((d) => d.kind === 'videoinput');
  } catch {
    return false;
  }
}

type Result = { kind: 'qr'; text: string } | { kind: 'photo'; jpeg: string } | { kind: 'file' } | null;

/** Abre a câmera numa janela por cima. mode 'qr' lê sozinho; 'photo' espera o botão. */
export function openWebcam(mode: 'qr' | 'photo', title: string): Promise<Result> {
  return new Promise((resolve) => {
    let done = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    let busy = false;

    const scrim = document.createElement('div');
    scrim.className = 'scrim webcam-scrim';
    const box = document.createElement('div');
    box.className = 'webcam';
    const h = document.createElement('div');
    h.className = 'webcam-title';
    h.textContent = title;
    const video = document.createElement('video');
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    const msg = document.createElement('div');
    msg.className = 'webcam-msg';
    msg.textContent = 'Ligando a câmera…';
    const row = document.createElement('div');
    row.className = 'webcam-row';
    const btn = (label: string, cls: string, on: () => void) => {
      const b = document.createElement('button');
      b.className = cls;
      b.textContent = label;
      b.setAttribute('data-nav', '');
      b.onclick = on;
      row.appendChild(b);
      return b;
    };

    const finish = (r: Result) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      window.removeEventListener('keydown', onKey, true);
      scrim.remove();
      resolve(r);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
      }
    };

    const canvas = document.createElement('canvas');
    const grab = (maxSide: number) => {
      const w0 = video.videoWidth;
      const h0 = video.videoHeight;
      if (!w0 || !h0) return null;
      const k = Math.min(1, maxSide / Math.max(w0, h0));
      canvas.width = Math.round(w0 * k);
      canvas.height = Math.round(h0 * k);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return ctx;
    };

    let shoot: HTMLButtonElement | null = null;
    if (mode === 'photo') {
      shoot = btn('Tirar foto', 'msg-btn', () => {
        if (!grab(1600)) return;
        const url = canvas.toDataURL('image/jpeg', 0.9);
        finish({ kind: 'photo', jpeg: url.slice(url.indexOf(',') + 1) });
      });
      shoot.disabled = true;
    }
    btn(mode === 'qr' ? 'Abrir uma foto do QR' : 'Escolher arquivo', 'msg-btn ghost', () => finish({ kind: 'file' }));
    btn('Cancelar', 'text-btn', () => finish(null));

    box.append(h, video, msg, row);
    scrim.appendChild(box);
    scrim.onclick = (e) => {
      if (e.target === scrim) finish(null);
    };
    document.body.appendChild(scrim);
    window.addEventListener('keydown', onKey, true);

    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((s) => {
        if (done) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        video.srcObject = s;
        msg.textContent = mode === 'qr' ? 'Mostre o QR para a câmera.' : 'Enquadre e toque em Tirar foto.';
        if (shoot) shoot.disabled = false;
        if (mode !== 'qr') return;
        timer = window.setInterval(() => {
          if (busy || done) return;
          const ctx = grab(800);
          if (!ctx) return;
          const { width: w, height: hh } = canvas;
          const px = ctx.getImageData(0, 0, w, hh).data;
          const luma = new Uint8Array(w * hh);
          for (let i = 0, j = 0; i < luma.length; i++, j += 4) luma[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
          let bin = '';
          for (let i = 0; i < luma.length; i += 0x8000) bin += String.fromCharCode(...luma.subarray(i, i + 0x8000));
          busy = true;
          invoke<string | null>('qr_decode_frame', { w, h: hh, luma: btoa(bin) })
            .then((text) => {
              if (text) finish({ kind: 'qr', text });
            })
            .catch(() => {})
            .finally(() => (busy = false));
        }, 400);
      })
      .catch(() => {
        msg.textContent = 'Não deu para abrir a câmera. Use uma foto.';
      });
  });
}
