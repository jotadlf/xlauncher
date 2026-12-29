/** true quando roda dentro do app de PC (Tauri); false no APK e no navegador. */
export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
