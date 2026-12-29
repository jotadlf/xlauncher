import { useEffect, useState } from 'react';
import { HomeScreen } from '../home/HomeScreen';
import { ModuleScreen } from '../components/ModuleScreen';
import { Sheet } from '../components/Sheet';
import type { EstoaModule } from '../modules/types';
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
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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
          <div className="sheet-foot">Estoa 0.2 para PC · GPLv3</div>
        </Sheet>
      )}
    </div>
  );
}
