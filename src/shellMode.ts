import { createContext, useContext } from 'react';

/** true dentro do menu de baixo (Estoa fora do modo launcher): lá o Chat Seguro se chama só "Chat" (pedido dele em 1/1). */
export const ShellContext = createContext(false);
export const useInShell = () => useContext(ShellContext);

/** A aba está na frente (no menu de baixo as abas ficam montadas escondidas). Fora do menu, sempre true. */
export const ActiveContext = createContext(true);
export const useTabActive = () => useContext(ActiveContext);
