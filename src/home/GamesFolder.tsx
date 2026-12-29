import type { AppEntry } from '../native/launcher';
import { AppTile } from '../components/AppTile';

interface Props {
  games: AppEntry[];
  favorites: Set<string>;
  onOpen: (a: AppEntry) => void;
  onMenu: (a: AppEntry) => void;
  onClose: () => void;
}

/** Pasta de jogos (antiga aba JOGOS). */
export function GamesFolder({ games, favorites, onOpen, onMenu, onClose }: Props) {
  return (
    <div className="panel">
      <div className="panel-head">
        <div className="panel-title">Jogos</div>
        <button className="text-btn" data-nav autoFocus onClick={onClose}>
          Fechar
        </button>
      </div>
      {games.length ? (
        <div className="grid">
          {games.map((a) => (
            <AppTile key={a.packageName + a.activity} app={a} favorite={favorites.has(a.packageName)} onOpen={onOpen} onMenu={onMenu} />
          ))}
        </div>
      ) : (
        <div className="empty">Nenhum jogo encontrado. Segure um app em Apps e marque como jogo.</div>
      )}
    </div>
  );
}
