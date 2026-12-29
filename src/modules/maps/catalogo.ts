/**
 * Mapas que o Estoa oferece para baixar. O workflow "Mapas offline"
 * (.github/workflows/mapas.yml) lê esta lista, recorta cada um do mapa-múndi
 * da Protomaps (dados OpenStreetMap, ODbL) e publica no release "mapas".
 * `size` (bytes) é preenchido depois de gerar, para mostrar antes de baixar.
 * Só sintaxe que o Node lê direto (sem enum etc.): o workflow importa este arquivo.
 */
export interface MapaCatalogo {
  id: string;
  nome: string;
  grupo: string;
  /** oeste, sul, leste, norte. Sem bbox = mundo inteiro. */
  bbox?: [number, number, number, number];
  maxzoom: number;
  /** Endereço próprio (o de Goiás veio antes, no release mapa-goias). */
  url?: string;
  size?: number;
  nota?: string;
}

export const RELEASE_MAPAS = 'https://github.com/jotadlf/xlauncher/releases/download/mapas/';

const catalogo: MapaCatalogo[] = [
  { id: 'mundo', nome: 'Mundo (leve)', grupo: 'Mundo', maxzoom: 6, nota: 'Países, estados, cidades grandes e estradas principais. Sem ruas.', size: 45233380 },
  { id: 'brasil', nome: 'Brasil (leve)', grupo: 'Mundo', bbox: [-74.1, -33.8, -28.8, 5.3], maxzoom: 9, nota: 'Cidades e estradas do país inteiro. Sem ruas.', size: 63065303 },

  { id: 'goias', nome: 'Goiás e DF', grupo: 'Estados do Brasil', bbox: [-53.4, -19.6, -45.8, -12.3], maxzoom: 15, url: 'https://github.com/jotadlf/xlauncher/releases/download/mapa-goias/goias.pmtiles', size: 362669215 },
  { id: 'br-ac', nome: 'Acre', grupo: 'Estados do Brasil', bbox: [-73.4, -11.52, -66.4, -7.12], maxzoom: 15, size: 93120936 },
  { id: 'br-al', nome: 'Alagoas', grupo: 'Estados do Brasil', bbox: [-38.5, -10.91, -34.73, -8.34], maxzoom: 15, size: 78496548 },
  { id: 'br-ap', nome: 'Amapá', grupo: 'Estados do Brasil', bbox: [-52.95, -1.44, -50.2, 4.34], maxzoom: 15, size: 28843804 },
  { id: 'br-am', nome: 'Amazonas', grupo: 'Estados do Brasil', bbox: [-73.09, -9.24, -56.21, 0.38], maxzoom: 15, size: 289738409 },
  { id: 'br-ba', nome: 'Bahia', grupo: 'Estados do Brasil', bbox: [-46.29, -18.58, -37.11, -8.22], maxzoom: 15, size: 503796906 },
  { id: 'br-ce', nome: 'Ceará', grupo: 'Estados do Brasil', bbox: [-41.74, -8.32, -36.85, -2.29], maxzoom: 15, size: 242397825 },
  { id: 'br-es', nome: 'Espírito Santo', grupo: 'Estados do Brasil', bbox: [-42.34, -21.65, -39.24, -17.6], maxzoom: 15, size: 410656703 },
  { id: 'br-ma', nome: 'Maranhão', grupo: 'Estados do Brasil', bbox: [-48.93, -9.6, -41.41, -0.7], maxzoom: 15, size: 246015408 },
  { id: 'br-mt', nome: 'Mato Grosso', grupo: 'Estados do Brasil', bbox: [-61.97, -18.32, -50.01, -8.96], maxzoom: 15, size: 326086561 },
  { id: 'br-ms', nome: 'Mato Grosso do Sul', grupo: 'Estados do Brasil', bbox: [-58.38, -24.47, -50.6, -17.07], maxzoom: 15, size: 310686893 },
  { id: 'br-mg', nome: 'Minas Gerais', grupo: 'Estados do Brasil', bbox: [-51.19, -23.35, -39.44, -13.77], maxzoom: 15, size: 1527132148 },
  { id: 'br-pa', nome: 'Pará', grupo: 'Estados do Brasil', bbox: [-58.25, -9.83, -45.64, 0.35], maxzoom: 15, size: 275864613 },
  { id: 'br-pb', nome: 'Paraíba', grupo: 'Estados do Brasil', bbox: [-39.18, -8.65, -34.32, -5.69], maxzoom: 15, size: 165126325 },
  { id: 'br-pr', nome: 'Paraná', grupo: 'Estados do Brasil', bbox: [-55.08, -26.98, -47.82, -22.05], maxzoom: 15, size: 552443724 },
  { id: 'br-pe', nome: 'Pernambuco', grupo: 'Estados do Brasil', bbox: [-41.51, -9.89, -31.91, -3.34], maxzoom: 15, size: 401531301 },
  { id: 'br-pi', nome: 'Piauí', grupo: 'Estados do Brasil', bbox: [-46.41, -11.32, -40.11, -2.36], maxzoom: 15, size: 267620606 },
  { id: 'br-rj', nome: 'Rio de Janeiro', grupo: 'Estados do Brasil', bbox: [-45.22, -23.72, -40.54, -20.43], maxzoom: 15, size: 304597192 },
  { id: 'br-rn', nome: 'Rio Grande do Norte', grupo: 'Estados do Brasil', bbox: [-38.99, -7.44, -34.5, -4.34], maxzoom: 15, size: 118049956 },
  { id: 'br-rs', nome: 'Rio Grande do Sul', grupo: 'Estados do Brasil', bbox: [-58.05, -34.19, -49.23, -26.66], maxzoom: 15, size: 538372651 },
  { id: 'br-ro', nome: 'Rondônia', grupo: 'Estados do Brasil', bbox: [-65.83, -13.99, -59.65, -8.26], maxzoom: 15, size: 78494080 },
  { id: 'br-rr', nome: 'Roraima', grupo: 'Estados do Brasil', bbox: [-61.87, 0.38, -59.12, 5.1], maxzoom: 15, size: 35957697 },
  { id: 'br-sc', nome: 'Santa Catarina', grupo: 'Estados do Brasil', bbox: [-54.22, -29.81, -48.01, -25.53], maxzoom: 15, size: 407955305 },
  { id: 'br-sp', nome: 'São Paulo', grupo: 'Estados do Brasil', bbox: [-53.56, -25.51, -43.83, -19.45], maxzoom: 15, size: 973650620 },
  { id: 'br-se', nome: 'Sergipe', grupo: 'Estados do Brasil', bbox: [-38.68, -12.02, -35.96, -9.15], maxzoom: 15, size: 59809379 },
  { id: 'br-to', nome: 'Tocantins', grupo: 'Estados do Brasil', bbox: [-50.45, -13.54, -45.91, -4.76], maxzoom: 15, size: 119827071 },

  { id: 'cl', nome: 'Chile', grupo: 'Outros países', bbox: [-75.8, -56.0, -66.4, -17.4], maxzoom: 15, size: 1142318451 },
  { id: 'ar', nome: 'Argentina', grupo: 'Outros países', bbox: [-73.6, -55.1, -53.6, -21.8], maxzoom: 14, size: 1096184663 },
  { id: 'py', nome: 'Paraguai', grupo: 'Outros países', bbox: [-62.7, -27.6, -54.2, -19.3], maxzoom: 15, size: 365639368 },
  { id: 'uy', nome: 'Uruguai', grupo: 'Outros países', bbox: [-58.5, -35.0, -53.0, -30.0], maxzoom: 15, size: 189074647 },
  { id: 'bo', nome: 'Bolívia', grupo: 'Outros países', bbox: [-69.7, -22.9, -57.4, -9.6], maxzoom: 15, size: 613631825 },
  { id: 'pe', nome: 'Peru', grupo: 'Outros países', bbox: [-81.4, -18.4, -68.6, 0.0], maxzoom: 14, size: 410647514 },
  { id: 'pt', nome: 'Portugal', grupo: 'Outros países', bbox: [-9.6, 36.9, -6.1, 42.2], maxzoom: 15, size: 655825714 },
  { id: 'es', nome: 'Espanha', grupo: 'Outros países', bbox: [-9.4, 35.9, 4.4, 43.9], maxzoom: 15, nota: 'Continente e Baleares (sem Canárias).', size: 1714321857 },
];

export default catalogo;

export const urlDoMapa = (m: MapaCatalogo) => m.url ?? RELEASE_MAPAS + m.id + '.pmtiles';
