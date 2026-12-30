import { useCallback, useEffect, useMemo, useState } from 'react';
import { HomeScreen, estoaItem } from '../home/HomeScreen';
import { AllApps } from '../components/AllApps';
import { PanicSheet } from '../components/PanicSheet';
import { loadPrefs, savePrefs, type Prefs } from '../store';
import { addToHome, getLayout, withLayout, type HomeLayout } from '../home/layout';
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
  const [drawer, setDrawer] = useState(false);
  const [panic, setPanic] = useState(false);
  // Mesma arrumação do celular, salva no PC (fica ao atualizar por cima)
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const moduleIds = useMemo(() => modules.filter((m) => !m.androidOnly).map((m) => m.id), []);
  const layout = useMemo(() => getLayout(prefs, moduleIds), [prefs, moduleIds]);
  const setLayout = useCallback((l: HomeLayout) => {
    setPrefs((p) => {
      const n = withLayout(p, l);
      savePrefs(n);
      return n;
    });
  }, []);

  // Esc fecha o módulo (no celular é o botão Voltar).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!window.dispatchEvent(new Event('estoaback', { cancelable: true }))) return;
        setMod(null);
        setSettings(false);
        setDrawer(false);
        setPanic(false);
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
        apps={new Map()}
        loading={false}
        onOpenApp={() => {}}
        onAppMenu={() => {}}
        onOpenModule={setMod}
        onGames={() => {}}
        onAllApps={() => setDrawer(true)}
        onSettings={() => setSettings(true)}
        layout={layout}
        onLayout={setLayout}
      />
      {drawer && (
        <AllApps
          apps={[]}
          favorites={new Set()}
          onOpen={() => {}}
          onMenu={() => {}}
          onClose={() => setDrawer(false)}
          emptyText="A gaveta está vazia. Segure um ícone da tela inicial e solte no topo para guardar aqui."
          onToHome={(id) => setLayout(addToHome(layout, id))}
          extras={layout.off
            .filter((id) => id !== 's:games')
            .map((id) => {
              const it = estoaItem(id);
              const run: Record<string, () => void> = {
                's:apps': () => setDrawer(false),
                's:settings': () => { setDrawer(false); setSettings(true); },
                's:panic': () => { setDrawer(false); setPanic(true); },
              };
              return {
                id,
                label: it?.label ?? id,
                icon: it?.icon,
                onOpen: it?.mod ? () => { setDrawer(false); setMod(it.mod!); } : run[id] ?? (() => setDrawer(false)),
              };
            })
            .filter((x) => x.icon)}
        />
      )}
      {panic && <PanicSheet onClose={() => setPanic(false)} />}
      {mod && <ModuleScreen mod={mod} onClose={() => setMod(null)} />}
      {settings && (
        <Sheet title="Opções" onClose={() => setSettings(false)}>
          <div className="sheet-foot">Estoa 0.7 para PC · GPLv3</div>
        </Sheet>
      )}
    </div>
  );
}
