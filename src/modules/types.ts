import type { ComponentType } from 'react';

/** Um módulo offline do Estoa (Arquivos, Biblioteca, Mapas, Mensagens...). */
export interface EstoaModule {
  id: string;
  title: string;
  subtitle: string;
  /** Etapa do plano em que o módulo é construído. */
  stage: number;
  icon: ComponentType;
  /** Tela do módulo. Enquanto não existe, mostra o placeholder. */
  Screen?: ComponentType<{ onClose: () => void }>;
  planned: string[];
}
