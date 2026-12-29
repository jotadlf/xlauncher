import type { ReactNode } from 'react';

/**
 * Ícones "de app" dos módulos do Bunker, no estilo de tela de celular:
 * quadrado arredondado colorido com um desenho branco.
 * A chave é o `id` do módulo em src/modules/registry.ts.
 */
const g = { fill: 'none', stroke: '#fff', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

interface AppIconSpec {
  bg: string;
  glyph: ReactNode;
}

export const bunkerIcons: Record<string, AppIconSpec> = {
  stock: {
    bg: 'linear-gradient(160deg, #c08a5a, #8a5a32)',
    glyph: (
      <svg viewBox="0 0 24 24" {...g}>
        <path d="M3.5 8 12 4l8.5 4v8.5L12 20.5l-8.5-4z" fill="#fff" stroke="none" />
        <path d="M3.5 8 12 12l8.5-4M12 12v8.5" stroke="#8a5a32" />
      </svg>
    ),
  },
  messages: {
    bg: 'linear-gradient(160deg, #4cd964, #1fa84a)',
    glyph: (
      <svg viewBox="0 0 24 24" {...g}>
        <path d="M12 4c4.7 0 8.5 3.1 8.5 7s-3.8 7-8.5 7c-1 0-2-.1-2.9-.4L5 19.5l1.2-3.6C4.5 14.6 3.5 12.9 3.5 11c0-3.9 3.8-7 8.5-7z" fill="#fff" stroke="none" />
      </svg>
    ),
  },
  maps: {
    bg: 'linear-gradient(160deg, #5ac8fa, #2b7de9)',
    glyph: (
      <svg viewBox="0 0 24 24" {...g}>
        <path d="M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21z" fill="#fff" stroke="none" />
        <circle cx="12" cy="10.5" r="2.3" fill="#2b7de9" stroke="none" />
      </svg>
    ),
  },
  family: {
    bg: 'linear-gradient(160deg, #ff8fa3, #d9446a)',
    glyph: (
      <svg viewBox="0 0 24 24" fill="#fff">
        <circle cx="8.5" cy="8" r="3" />
        <path d="M2.5 18.5c0-3.3 2.7-5.8 6-5.8s6 2.5 6 5.8z" />
        <circle cx="17" cy="9.5" r="2.3" />
        <path d="M16 18.5h5.5c0-2.7-2-4.7-4.5-4.7-.9 0-1.7.2-2.4.6 1 1.1 1.4 2.5 1.4 4.1z" />
      </svg>
    ),
  },
  library: {
    bg: 'linear-gradient(160deg, #ffb340, #f0821e)',
    glyph: (
      <svg viewBox="0 0 24 24" {...g}>
        <path d="M5 5.5C7.5 4.5 10 4.7 12 6c2-1.3 4.5-1.5 7-.5v13c-2.5-1-5-.8-7 .5-2-1.3-4.5-1.5-7-.5z" fill="#fff" stroke="none" />
        <path d="M12 6v13" stroke="#f0821e" />
      </svg>
    ),
  },
  sync: {
    bg: 'linear-gradient(160deg, #40d0c0, #13998b)',
    glyph: (
      <svg viewBox="0 0 24 24" {...g}>
        <path d="M5 12a7 7 0 0 1 12-4.9L19 9" />
        <path d="M19 4.5V9h-4.5" />
        <path d="M19 12a7 7 0 0 1-12 4.9L5 15" />
        <path d="M5 19.5V15h4.5" />
      </svg>
    ),
  },
};

/** Ícones do sistema do Estoa (dock). */
export const systemIcons = {
  games: {
    bg: 'linear-gradient(160deg, #a78bfa, #6d4ae0)',
    glyph: (
      <svg viewBox="0 0 24 24" {...g}>
        <path d="M7 8h10a4 4 0 0 1 3.9 4.8l-.8 3.6a2.2 2.2 0 0 1-3.8.9L14.5 15h-5l-1.8 2.3a2.2 2.2 0 0 1-3.8-.9l-.8-3.6A4 4 0 0 1 7 8z" fill="#fff" stroke="none" />
        <path d="M8 10.5v3M6.5 12h3" stroke="#6d4ae0" />
        <circle cx="16" cy="11" r=".9" fill="#6d4ae0" stroke="none" />
        <circle cx="17.5" cy="13" r=".9" fill="#6d4ae0" stroke="none" />
      </svg>
    ),
  },
  apps: {
    bg: 'linear-gradient(160deg, #3a3d46, #24262d)',
    glyph: (
      <svg viewBox="0 0 24 24" fill="#fff">
        {[6, 12, 18].flatMap((y) => [6, 12, 18].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.7" />))}
      </svg>
    ),
  },
  settings: {
    bg: 'linear-gradient(160deg, #8e8e93, #5c5c61)',
    glyph: (
      <svg viewBox="0 0 24 24" {...g}>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
      </svg>
    ),
  },
} satisfies Record<string, AppIconSpec>;

export function AppIcon({ spec }: { spec: AppIconSpec }) {
  return (
    <span className="app-icon" style={{ background: spec.bg }}>
      {spec.glyph}
    </span>
  );
}
