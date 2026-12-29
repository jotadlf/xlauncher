import { lazy, Suspense } from 'react';

// O MapLibre é pesado: só carrega quando abre o Família.
const FamilyScreen = lazy(() => import('./FamilyScreen'));

export function FamilyModule({ onClose }: { onClose: () => void }) {
  return (
    <Suspense fallback={<div className="panel"><div className="empty">Abrindo…</div></div>}>
      <FamilyScreen onClose={onClose} />
    </Suspense>
  );
}
