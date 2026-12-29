import { useRef, useState, type ReactNode } from 'react';
import { PanicSheet } from '../components/PanicSheet';
import type { AppEntry } from '../native/launcher';
import type { EstoaModule } from '../modules/types';
import { modules } from '../modules/registry';
import { AppTile } from '../components/AppTile';
import { Clock } from '../components/Clock';
import { AppIcon, bunkerIcons, systemIcons } from './appIcons';

interface Props {
  favorites: AppEntry[];
  loading: boolean;
  onOpenApp: (a: AppEntry) => void;
  onAppMenu: (a: AppEntry) => void;
  onOpenModule: (m: EstoaModule) => void;
  onGames: () => void;
  onAllApps: () => void;
  onSettings: () => void;
  /** PC: sem apps do Android (sem Favoritos, Jogos e Apps). */
  desktop?: boolean;
}

/** Botão de ícone com nome embaixo, como na tela de um celular. */
function IconButton({ icon, label, onClick, dim }: { icon: ReactNode; label: string; onClick: () => void; dim?: boolean }) {
  return (
    <button className={'home-app' + (dim ? ' soon' : '')} data-nav onClick={onClick}>
      {icon}
      <span className="home-app-label">{label}</span>
    </button>
  );
}

/**
 * Tela inicial estilo smartphone: relógio, apps do Bunker,
 * favoritos e uma dock com Jogos, Apps e Opções.
 * Deslizar para cima abre a gaveta de apps.
 */
export function HomeScreen(p: Props) {
  const touch = useRef<{ y: number; t: number } | null>(null);
  const [panic, setPanic] = useState(false);
  return (
    <div
      className="home"
      onTouchStart={(e) => (touch.current = { y: e.touches[0].clientY, t: Date.now() })}
      onTouchEnd={(e) => {
        const s = touch.current;
        touch.current = null;
        if (!s) return;
        const dy = s.y - e.changedTouches[0].clientY;
        if (dy > 90 && Date.now() - s.t < 600) p.onAllApps();
      }}
    >
      <Clock />

      <div className="home-scroll">
        <section className="home-section">
          <div className="home-section-title">Bunker</div>
          <div className="home-grid">
            {modules.filter((m) => !(p.desktop && m.androidOnly)).map((m) => {
              const spec = bunkerIcons[m.id];
              const Fallback = m.icon;
              const icon = spec ? (
                <AppIcon spec={spec} />
              ) : (
                <span className="app-icon app-icon-plain">
                  <Fallback />
                </span>
              );
              return <IconButton key={m.id} icon={icon} label={m.title} dim={!m.Screen} onClick={() => p.onOpenModule(m)} />;
            })}
          </div>
        </section>

        {!p.desktop && (
        <section className="home-section">
          <div className="home-section-title">Favoritos</div>
          {p.loading ? (
            <div className="home-hint">Carregando apps…</div>
          ) : p.favorites.length ? (
            <div className="home-grid">
              {p.favorites.map((a) => (
                <AppTile key={a.packageName + a.activity} app={a} favorite={false} onOpen={p.onOpenApp} onMenu={p.onAppMenu} />
              ))}
            </div>
          ) : (
            <div className="home-hint">Abra Apps, segure um app e toque em Favoritar para ele aparecer aqui.</div>
          )}
        </section>
        )}
      </div>

      <nav className="dock">
        {!p.desktop && <IconButton icon={<AppIcon spec={systemIcons.games} />} label="Jogos" onClick={p.onGames} />}
        {!p.desktop && <IconButton icon={<AppIcon spec={systemIcons.apps} />} label="Apps" onClick={p.onAllApps} />}
        <IconButton icon={<AppIcon spec={systemIcons.settings} />} label="Opções" onClick={p.onSettings} />
        {!p.desktop && <IconButton icon={<AppIcon spec={systemIcons.panic} />} label="Pânico" onClick={() => setPanic(true)} />}
      </nav>
      {panic && <PanicSheet onClose={() => setPanic(false)} />}
    </div>
  );
}
