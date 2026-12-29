import { useEffect, useState } from 'react';
import { HomeScreen } from '../home/HomeScreen';
import { ModuleScreen } from '../components/ModuleScreen';
import { Sheet } from '../components/Sheet';
import type { EstoaModule } from '../modules/types';
import { modules } from '../modules/registry';
import { moveFocus } from '../nav';
import '../home/home.css';
import './desktop.css';

/**
 * Estoa no PC: a mesma tela inicial e o mesmo Bunker do celular.
 * Só não tem os apps do Android (Favoritos, Jogos e Apps).
 */
export default function DesktopApp() {
  const [mod, setMod] = useState<EstoaModule | null>(null);
  const [settings, setSettings] = useState(false);

  // Esc fecha o módulo (no celular é o botão Voltar).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!window.dispatchEvent(new Event('estoaback', { cancelable: true }))) return;
        setMod(null);
        setSettings(false);
        return;
      }
      if (!e.key.startsWith('Arrow')) return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
      e.preventDefault();
      moveFocus(e.key as 'ArrowUp', document.querySelector('.scrim, .panel') ?? document);
    };
    // Um módulo pede para abrir outro (ex.: Mensagens → Mapas), igual ao celular.
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent<{ module: string }>).detail?.module;
      const m = modules.find((x) => x.id === id);
      if (m) setMod(m);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('estoaopen', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('estoaopen', onOpen);
    };
  }, []);

  return (
    <div className="shell-home desk">
      <HomeScreen
        desktop
        favorites={[]}
        loading={false}
        onOpenApp={() => {}}
        onAppMenu={() => {}}
        onOpenModule={setMod}
        onGames={() => {}}
        onAllApps={() => {}}
        onSettings={() => setSettings(true)}
      />
      {mod && <ModuleScreen mod={mod} onClose={() => setMod(null)} />}
      {settings && (
        <Sheet title="Opções" onClose={() => setSettings(false)}>
          <div className="sheet-foot">Estoa 0.5.1 para PC · GPLv3</div>
        </Sheet>
      )}
    </div>
  );
}
