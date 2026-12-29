import { useRef, useState, type ReactNode } from 'react';
import { PanicSheet } from '../components/PanicSheet';
import type { AppEntry } from '../native/launcher';
import type { EstoaModule } from '../modules/types';
import { modules } from '../modules/registry';
import { AppTile } from '../components/AppTile';
import { Clock } from '../components/Clock';
import { AppIcon, bunkerIcons, systemIcons } from './appIcons';
import { applyOrder, moveInList, sortBusy, useSortable, type SortBind } from '../components/sortable';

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
  /** Ordem salva dos ícones do Bunker. Sem onBunkerOrder, não dá para arrastar. */
  bunkerOrder?: string[];
  onBunkerOrder?: (ids: string[]) => void;
  /** Nova ordem dos favoritos (pacotes), ao arrastar. */
  onFavoritesOrder?: (pkgs: string[]) => void;
  /** Favorito arrastado para a área "Gaveta": sai da tela inicial. */
  onRemoveFavorite?: (pkg: string) => void;
}

/** Botão de ícone com nome embaixo, como na tela de um celular. */
function IconButton({ icon, label, onClick, dim, sort }: { icon: ReactNode; label: string; onClick: () => void; dim?: boolean; sort?: SortBind }) {
  return (
    <button className={'home-app' + (dim ? ' soon' : '')} data-nav {...sort} onClick={onClick} onContextMenu={sort ? (e) => e.preventDefault() : undefined}>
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
  const [dragFav, setDragFav] = useState(false);

  const bunker = applyOrder(
    modules.filter((m) => !(p.desktop && m.androidOnly)),
    (m) => m.id,
    p.bunkerOrder,
  );
  const bunkerSort = useSortable(
    'bunker',
    { onMove: (id, over) => p.onBunkerOrder?.(moveInList(bunker.map((m) => m.id), id, over)) },
    !!p.onBunkerOrder,
  );
  const favSort = useSortable(
    'favorites',
    {
      onMove: (id, over) => p.onFavoritesOrder?.(moveInList(p.favorites.map((a) => a.packageName), id, over)),
      onDrop: (id, zone) => zone === 'drawer' && p.onRemoveFavorite?.(id),
      onLongPress: (id) => {
        const a = p.favorites.find((x) => x.packageName === id);
        if (a) p.onAppMenu(a);
      },
      onDragChange: (id) => setDragFav(!!id),
    },
    !!p.onFavoritesOrder,
  );

  return (
    <div
      className="home"
      onTouchStart={(e) => (touch.current = { y: e.touches[0].clientY, t: Date.now() })}
      onTouchEnd={(e) => {
        const s = touch.current;
        touch.current = null;
        if (!s || sortBusy()) return;
        const dy = s.y - e.changedTouches[0].clientY;
        if (dy > 90 && Date.now() - s.t < 600) p.onAllApps();
      }}
    >
      <Clock />

      <div className="home-scroll">
        <section className="home-section">
          <div className="home-section-title">Bunker</div>
          <div className="home-grid">
            {bunker.map((m) => {
              const spec = bunkerIcons[m.id];
              const Fallback = m.icon;
              const icon = spec ? (
                <AppIcon spec={spec} />
              ) : (
                <span className="app-icon app-icon-plain">
                  <Fallback />
                </span>
              );
              return (
                <IconButton
                  key={m.id}
                  icon={icon}
                  label={m.title}
                  dim={!m.Screen}
                  sort={p.onBunkerOrder ? bunkerSort(m.id) : undefined}
                  onClick={() => p.onOpenModule(m)}
                />
              );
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
                <AppTile
                  key={a.packageName + a.activity}
                  app={a}
                  favorite={false}
                  onOpen={p.onOpenApp}
                  onMenu={p.onAppMenu}
                  sort={p.onFavoritesOrder ? favSort(a.packageName) : undefined}
                />
              ))}
            </div>
          ) : (
            <div className="home-hint">Abra Apps, segure um app e arraste para cima para ele aparecer aqui.</div>
          )}
        </section>
        )}
      </div>

      {/* Ao arrastar um favorito, a área de descer para a gaveta aparece por cima da dock. */}
      <div className="dock-wrap">
        <nav className="dock">
          {!p.desktop && <IconButton icon={<AppIcon spec={systemIcons.games} />} label="Jogos" onClick={p.onGames} />}
          {!p.desktop && <IconButton icon={<AppIcon spec={systemIcons.apps} />} label="Apps" onClick={p.onAllApps} />}
          <IconButton icon={<AppIcon spec={systemIcons.settings} />} label="Opções" onClick={p.onSettings} />
          {!p.desktop && <IconButton icon={<AppIcon spec={systemIcons.panic} />} label="Pânico" onClick={() => setPanic(true)} />}
        </nav>
        {dragFav && (
          <div className="drop-zone drop-zone-dock" data-drop-zone="drawer">
            Solte aqui para descer para a gaveta
          </div>
        )}
      </div>
      {panic && <PanicSheet onClose={() => setPanic(false)} />}
    </div>
  );
}
