/**
 * Ajustes do Estoa -> configurações de cada módulo: guarda a seção pedida e o
 * módulo a lê ao abrir (uma vez).
 */
const pending: Record<string, string | undefined> = {};

export function askSection(moduleId: string, section: string) {
  pending[moduleId] = section;
}

export function takeSection(moduleId: string): string | undefined {
  const s = pending[moduleId];
  pending[moduleId] = undefined;
  return s;
}
