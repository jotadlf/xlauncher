import { lazy, Suspense } from 'react';

// O MapLibre é pesado: só carrega quando abre o módulo Mapas.
const MapsScreen = lazy(() => import('./MapsScreen'));

export function MapsModule({ onClose }: { onClose: () => void }) {
  return (
    <Suspense fallback={<div className="panel"><div className="empty">Abrindo mapas…</div></div>}>
      <MapsScreen onClose={onClose} />
    </Suspense>
  );
}
