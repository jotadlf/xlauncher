/** Preferências locais (ficam só no aparelho). */
const KEY = 'estoa.prefs.v1';

export interface Prefs {
  favorites: string[];   // pacotes com estrela, na ordem em que foram marcados
  pinned: string[];      // apps fixados na aba APPS
  forceGame: string[];   // marcados como jogo à mão
  forceApp: string[];    // marcados como app à mão
  recent: string[];      // últimos abertos
  lastTab?: string;
  bunkerOrder?: string[]; // ordem dos ícones do Bunker (ids dos módulos)
  drawerOrder?: string[]; // ordem da gaveta (pacote/atividade); vazio = alfabética
  /** Arrumação da tela inicial (ver home/layout.ts). Sem ela, monta a partir de bunkerOrder e favorites. */
  home?: { top: string[]; dock: string[]; off: string[] };
  /** Pastas (0.2.1): id "f:<n>" -> nome e itens; valem na tela inicial e na grade simples. */
  folders?: Record<string, { name: string; items: string[] }>;
  /** Ordem da grade simples (quando o Estoa não é a tela inicial padrão). */
  grid?: string[];
}

const empty: Prefs = { favorites: [], pinned: [], forceGame: [], forceApp: [], recent: [] };

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty, ...JSON.parse(raw) } : { ...empty };
  } catch {
    return { ...empty };
  }
}

export function savePrefs(p: Prefs) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

export const toggleIn = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

export const pushRecent = (list: string[], id: string) =>
  [id, ...list.filter((x) => x !== id)].slice(0, 15);
