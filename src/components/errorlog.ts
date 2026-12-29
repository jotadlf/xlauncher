import { Capacitor, registerPlugin } from '@capacitor/core';

/** Registro dos erros da tela, para a pessoa copiar. Fica só no aparelho. */
const KEY = 'estoa.errlog';
const native = Capacitor.isNativePlatform() ? registerPlugin<{ jsLog(o: { text: string }): Promise<void> }>('Messages') : null;

export function logError(where: string, e: unknown) {
  const err = e as { message?: string; stack?: string };
  const text = `${new Date().toLocaleString('pt-BR')} [${where}] ${err?.message ?? String(e)}\n${err?.stack ?? ''}`.trim();
  try {
    const list: string[] = JSON.parse(localStorage.getItem(KEY) || '[]');
    list.push(text.slice(0, 4000));
    localStorage.setItem(KEY, JSON.stringify(list.slice(-30)));
  } catch {
    /* sem espaço */
  }
  native?.jsLog({ text: text.slice(0, 2000) }).catch(() => {});
}

export function readErrors(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

export function clearErrors() {
  localStorage.removeItem(KEY);
}

let installed = false;
export function installErrorLog() {
  if (installed) return;
  installed = true;
  window.addEventListener('error', (ev) => logError('erro', ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', (ev) => logError('promessa', ev.reason));
}
