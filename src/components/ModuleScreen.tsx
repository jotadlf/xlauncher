import type { EstoaModule } from '../modules/types';
import { ErrorBoundary } from './ErrorBoundary';
import { BunkerLock } from './BunkerLock';
import { isDesktop } from '../platform';
import { Capacitor } from '@capacitor/core';

/** O Bunker inteiro fica atrás da senha do Estoa (só no celular; o PC está pausado). */
const LOCKED = new Set(['sync', 'library', 'maps', 'messages', 'stock']);

/** Abre o módulo; enquanto a etapa não chega, mostra o que está planejado. */
export function ModuleScreen({ mod, onClose }: { mod: EstoaModule; onClose: () => void }) {
  if (mod.Screen) {
    const screen = (
      <ErrorBoundary name={mod.title} onClose={onClose}>
        <mod.Screen onClose={onClose} />
      </ErrorBoundary>
    );
    if (!isDesktop && Capacitor.isNativePlatform() && LOCKED.has(mod.id))
      return <BunkerLock title={mod.title} onClose={onClose}>{screen}</BunkerLock>;
    return screen;
  }
  const Icon = mod.icon;
  return (
    <div className="panel">
      <div className="panel-head">
        <div className="panel-title">{mod.title}</div>
        <button className="text-btn" data-nav autoFocus onClick={onClose}>
          Fechar
        </button>
      </div>
      <div className="placeholder">
        <div className="placeholder-icon">
          <Icon />
        </div>
        <div className="placeholder-stage">Etapa {mod.stage} · em construção</div>
        <ul>
          {mod.planned.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
