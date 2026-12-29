import type { EstoaModule } from './types';
import { BookIcon, BoxIcon, ChatIcon, FamilyIcon, MapIcon, SyncIcon } from './icons';
import { SyncScreen } from './sync/SyncScreen';
import { LibraryScreen } from './library/LibraryScreen';
import { MapsModule } from './maps/MapsModule';
import { MessagesScreen } from './messages/MessagesScreen';
import { FamilyModule } from './family/FamilyModule';
import { StockScreen } from './stock/StockScreen';

/**
 * Módulos offline. Cada etapa troca o placeholder pela tela real
 * (campo `Screen`) e, quando precisar, um plugin nativo em
 * android/app/src/main/java/com/atx/estoa/<modulo>/.
 */
export const modules: EstoaModule[] = [
  {
    id: 'sync',
    title: 'Arquivos',
    subtitle: 'Sincronizar fotos e pastas',
    stage: 2,
    icon: SyncIcon,
    Screen: SyncScreen,
    planned: ['Syncthing embutido', 'Pastas e aparelhos', 'Enviar e receber, só enviar, só receber'],
  },
  {
    id: 'library',
    title: 'Biblioteca',
    subtitle: 'Wikipédia e livros offline',
    stage: 3,
    icon: BookIcon,
    Screen: LibraryScreen,
    planned: ['Arquivos ZIM via libkiwix', 'Página inicial por grupos', 'Busca e links entre artigos'],
  },
  {
    id: 'maps',
    title: 'Mapas',
    subtitle: 'Goiás sem internet',
    stage: 4,
    icon: MapIcon,
    Screen: MapsModule,
    planned: ['MapLibre com mapa offline', 'Busca de lugares', 'Pontos salvos'],
  },
  {
    id: 'messages',
    title: 'Mensagens',
    subtitle: 'Conversas criptografadas',
    stage: 5,
    icon: ChatIcon,
    Screen: MessagesScreen,
    planned: ['Núcleo Briar (Bramble) com Tor', 'Tudo salvo no celular', 'Caixa de correio no Note 11'],
  },
  {
    id: 'family',
    title: 'Família',
    subtitle: 'Onde cada um está',
    stage: 7,
    icon: FamilyIcon,
    Screen: FamilyModule,
    planned: ['Posição de quem compartilha com você', 'Pedido ao abrir e envio a cada 30 min', 'Criptografado, sem servidor'],
    androidOnly: true,
  },
  {
    id: 'stock',
    title: 'Estoque',
    subtitle: 'Água, comida e kit da casa',
    stage: 6,
    icon: BoxIcon,
    Screen: StockScreen,
    planned: ['Meta por idade e número de pessoas', 'O que tem, o que falta e validade', 'Remédios da família', 'Compartilhar com outro celular'],
    androidOnly: true,
  },
];
