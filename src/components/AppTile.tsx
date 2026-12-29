import type { AppEntry } from '../native/launcher';
import { StarIcon } from '../modules/icons';
import { sortBusy, type SortBind } from './sortable';

interface Props {
  app: AppEntry;
  favorite: boolean;
  onOpen: (a: AppEntry) => void;
  onMenu: (a: AppEntry) => void;
  /** Segurar e arrastar para reordenar (ver sortable.ts). */
  sort?: SortBind;
}

export function AppTile({ app, favorite, onOpen, onMenu, sort }: Props) {
  return (
    <button
      className="tile"
      data-nav
      {...sort}
      onClick={() => onOpen(app)}
      onContextMenu={(e) => {
        e.preventDefault();
        // No toque, o menu abre ao soltar um "segurar" sem arrastar (sortable).
        if (sort && sortBusy()) return;
        onMenu(app);
      }}
      onKeyDown={(e) => {
        // Menu do app: tecla de menu, "m" ou Y do controle (chega como "y" em alguns aparelhos)
        if (e.key === 'ContextMenu' || e.key === 'm' || e.key === 'y') {
          e.preventDefault();
          onMenu(app);
        }
      }}
    >
      <span className="tile-icon">
        {app.icon ? <img src={app.icon} alt="" draggable={false} /> : <span className="tile-letter">{app.label.slice(0, 1)}</span>}
        {favorite && (
          <span className="tile-star">
            <StarIcon filled />
          </span>
        )}
      </span>
      <span className="tile-label">{app.label}</span>
    </button>
  );
}
