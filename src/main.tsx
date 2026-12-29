import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { isDesktop } from './platform';
import './styles.css';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installErrorLog } from './components/errorlog';

installErrorLog();

// Celular: tela inicial (launcher). PC (Tauri): pastas, aparelhos e módulos offline.
const Root = isDesktop ? lazy(() => import('./desktop/DesktopApp')) : lazy(() => import('./App'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary name="Estoa" onClose={() => location.reload()}>
      <Suspense fallback={null}>
        <Root />
      </Suspense>
    </ErrorBoundary>
  </StrictMode>,
);
