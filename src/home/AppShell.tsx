import { useEffect, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { modules } from '../modules/registry';
import { ModuleScreen } from '../components/ModuleScreen';
import { ActiveContext, ShellContext } from '../shellMode';

/** Abas do menu de baixo quando o Estoa não é a tela inicial (pedido dele em 1/1). */
export const TAB_MODS = ['messages', 'sync', 'maps', 'library'] as const;
export type TabId = (typeof TAB_MODS)[number] | 'mais';
export const isTabMod = (id: string): id is (typeof TAB_MODS)[number] => (TAB_MODS as readonly string[]).includes(id);

const LABEL: Record<TabId, string> = { messages: 'Chat', sync: 'Arquivos', maps: 'Mapas', library: 'Biblioteca', mais: 'Mais' };

function MoreIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
      <rect x="4" y="4" width="7" height="7" rx="2" />
      <rect x="13" y="4" width="7" height="7" rx="2" />
      <rect x="4" y="13" width="7" height="7" rx="2" />
      <rect x="13" y="13" width="7" height="7" rx="2" />
    </svg>
  );
}

interface Props {
  tab: TabId;
  onTab: (t: TabId) => void;
  /** Sobe quando outro módulo pede para abrir este (recarrega a aba com o pedido). */
  keys: Partial<Record<TabId, number>>;
  /** A grade do Estoa (Estoque, Ajustes, Pânico, pastas), na aba Mais. */
  more: ReactNode;
}

/**
 * Fora do modo launcher o Estoa vira um app de conversa: o Chat Seguro abre
 * primeiro e o menu de baixo leva aos outros módulos. Cada aba fica montada
 * depois de aberta (a conversa não se perde ao trocar de aba). No modo launcher
 * nada disso aparece.
 */
export function AppShell(p: Props) {
  const [seen, setSeen] = useState<TabId[]>([p.tab]);
  useEffect(() => setSeen((s) => (s.includes(p.tab) ? s : [...s, p.tab])), [p.tab]);
  return (
    <ShellContext.Provider value={true}>
    <div className="app-shell">
      {TAB_MODS.map((id) => {
        if (!seen.includes(id)) return null;
        const mod = modules.find((m) => m.id === id)!;
        return (
          <div key={id + ':' + (p.keys[id] ?? 0)} className="tab-pane" hidden={p.tab !== id}>
            <ActiveContext.Provider value={p.tab === id}>
              <ModuleScreen mod={mod} onClose={() => (id === 'messages' ? CapApp.minimizeApp().catch(() => {}) : p.onTab('messages'))} />
            </ActiveContext.Provider>
          </div>
        );
      })}
      {p.tab === 'mais' && <div className="tab-pane">{p.more}</div>}
      <nav className="tab-bar" aria-label="Menu do Estoa">
        {([...TAB_MODS, 'mais'] as TabId[]).map((id) => {
          const Icon = id === 'mais' ? MoreIcon : modules.find((m) => m.id === id)!.icon;
          return (
            <button key={id} className={'tab-btn' + (p.tab === id ? ' on' : '')} data-nav aria-current={p.tab === id ? 'page' : undefined} onClick={() => p.onTab(id)}>
              <span className="tab-ico"><Icon /></span>
              <span className="tab-label">{LABEL[id]}</span>
            </button>
          );
        })}
      </nav>
    </div>
    </ShellContext.Provider>
  );
}
