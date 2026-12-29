import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  title?: string;
  onClose: () => void;
  children: ReactNode;
}

/** Folha que sobe de baixo, para menus e opções. */
export function Sheet({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[data-nav]')?.focus();
  }, []);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" ref={ref} onClick={(e) => e.stopPropagation()} role="dialog">
        {title && <div className="sheet-title">{title}</div>}
        {children}
      </div>
    </div>
  );
}

export function SheetItem({ children, onClick, muted }: { children: ReactNode; onClick: () => void; muted?: boolean }) {
  return (
    <button className={'sheet-item' + (muted ? ' muted' : '')} data-nav onClick={onClick}>
      {children}
    </button>
  );
}
