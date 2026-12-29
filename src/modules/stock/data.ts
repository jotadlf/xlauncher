/**
 * Números de referência do Estoque e de onde cada um vem.
 * Tudo aqui é orientação básica para planejamento, não regra.
 */

export interface Source {
  id: string;
  name: string;
  url: string;
  what: string;
}

export const SOURCES: Source[] = [
  { id: 'dcn', name: 'Defesa Civil Nacional (via Corpo de Bombeiros de Goiás)', url: 'https://goias.gov.br/bombeiros-de-goias-explicam-carater-preventivo-de-alerta-nacional-da-defesa-civil/', what: 'Kit para a família passar 72 horas.' },
  { id: 'dcpr', name: 'Defesa Civil do Paraná: Kit de Emergência pessoal', url: 'https://www.defesacivil.pr.gov.br/Pagina/Kit-de-Emergencia-pessoal', what: '2 litros de água por pessoa por dia e a lista de itens do kit.' },
  { id: 'rgkit', name: 'Ready.gov: Build a Kit', url: 'https://www.ready.gov/kit', what: '1 galão (3,8 L) de água por pessoa por dia, para beber e higiene; itens do kit, bebês, pets e documentos.' },
  { id: 'rgwater', name: 'Ready.gov: Water', url: 'https://www.ready.gov/water', what: 'Calor forte pode dobrar a necessidade; trocar a água guardada em casa a cada 6 meses; recipiente limpo, local fresco e escuro.' },
  { id: 'rgfood', name: 'Ready.gov: Food', url: 'https://www.ready.gov/food', what: 'Comida não perecível e pronta para comer; abridor manual; não usar lata estufada, amassada ou enferrujada.' },
  { id: 'ms', name: 'Ministério da Saúde: Cuidados com a água', url: 'https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/e/enchentes/cuidados-com-a-agua', what: '2 gotas de hipoclorito de sódio 2,5% por litro, esperar 30 minutos, beber em até 24 h; ou ferver por 5 minutos.' },
  { id: 'sphere', name: 'Projeto Esfera (Sphere), padrões mínimos de alimentação', url: 'https://emergency.unhcr.org/sites/default/files/2024-05/SphereFS%2BN.pdf', what: '2.100 kcal por pessoa por dia para planejar rações.' },
  { id: 'usda', name: 'USDA: calorias estimadas por dia (pessoa sedentária)', url: 'https://fns-prod.azureedge.us/sites/default/files/EstimatedCalorieNeedsPerDay.pdf', what: '2-3 anos: 1.000; 4-8: 1.200-1.400; 9-13: 1.400-2.000; 14-18: 1.800-2.400; 51+: 1.600-2.200 kcal.' },
  { id: 'app', name: 'Estimativa do Estoa', url: '', what: 'Número que nenhuma fonte acima dá. Ajuste ao seu caso.' },
];

export const sourceIndex = (id: string) => SOURCES.findIndex((s) => s.id === id) + 1;

export type Group = 'bebe' | 'crianca' | 'jovem' | 'adulto' | 'idoso';

export const GROUPS: { id: Group; label: string; ages: string; kcal: number; src: string }[] = [
  { id: 'bebe', label: 'Bebês', ages: '0 a 1 ano', kcal: 0, src: 'rgkit' },
  { id: 'crianca', label: 'Crianças', ages: '2 a 8 anos', kcal: 1200, src: 'usda' },
  { id: 'jovem', label: 'Jovens', ages: '9 a 17 anos', kcal: 1800, src: 'usda' },
  { id: 'adulto', label: 'Adultos', ages: '18 a 59 anos', kcal: 2100, src: 'sphere' },
  { id: 'idoso', label: 'Idosos', ages: '60 anos ou mais', kcal: 1800, src: 'usda' },
];

/** Água por pessoa por dia, em litros. */
export const WATER = {
  drink: 2, // Defesa Civil PR
  total: 3.8, // Ready.gov: 1 galão para beber e higiene
  get hygiene() { return +(this.total - this.drink).toFixed(1); },
  petDefault: 1, // estimativa do app
};

export const PERIODS = [
  { days: 3, label: '3 dias', hint: '72 horas, o mínimo da Defesa Civil' },
  { days: 7, label: '1 semana', hint: '' },
  { days: 14, label: '2 semanas', hint: '' },
  { days: 30, label: '1 mês', hint: '' },
];

/** Quantos dias antes de vencer o item aparece como "perto de vencer". */
export const SOON_DAYS = 30;

/** Como a meta de um item cresce com a casa. */
export type Per = 'casa' | 'pessoa' | 'bebe-dia' | 'bebe' | 'pet-dia';

export interface ItemDef {
  key: string;
  name: string;
  section: string;
  qty: number;
  per: Per;
  unit: string;
  src: string;
  tip?: string;
  /** Só aparece se a casa tiver bebê/pet. */
  needs?: 'bebe' | 'pet';
}

export const SECTIONS = ['Luz, rádio e energia', 'Higiene e limpeza', 'Abrigo e ferramentas', 'Documentos e dinheiro', 'Bebês', 'Pets'];

export const ITEMS: ItemDef[] = [
  { key: 'lanterna', name: 'Lanterna', section: 'Luz, rádio e energia', qty: 1, per: 'casa', unit: 'un', src: 'rgkit' },
  { key: 'pilhas', name: 'Pilhas extras (do tamanho da lanterna e do rádio)', section: 'Luz, rádio e energia', qty: 1, per: 'casa', unit: 'jogo', src: 'rgkit', tip: 'Guarde fora dos aparelhos para não vazar.' },
  { key: 'radio', name: 'Rádio a pilha ou a manivela', section: 'Luz, rádio e energia', qty: 1, per: 'casa', unit: 'un', src: 'rgkit', tip: 'A Defesa Civil avisa pelo rádio quando falta internet.' },
  { key: 'bateria', name: 'Carregador e bateria portátil (power bank)', section: 'Luz, rádio e energia', qty: 1, per: 'casa', unit: 'un', src: 'rgkit', tip: 'Deixe carregada e confira todo mês.' },
  { key: 'fosforo', name: 'Fósforos em pote fechado', section: 'Luz, rádio e energia', qty: 1, per: 'casa', unit: 'caixa', src: 'dcpr' },

  { key: 'socorros', name: 'Kit de primeiros socorros', section: 'Higiene e limpeza', qty: 1, per: 'casa', unit: 'kit', src: 'rgkit' },
  { key: 'escova', name: 'Escova de dentes', section: 'Higiene e limpeza', qty: 1, per: 'pessoa', unit: 'un', src: 'dcpr' },
  { key: 'pasta', name: 'Creme dental', section: 'Higiene e limpeza', qty: 1, per: 'casa', unit: 'tubo', src: 'dcpr' },
  { key: 'sabonete', name: 'Sabonete', section: 'Higiene e limpeza', qty: 1, per: 'pessoa', unit: 'un', src: 'dcpr' },
  { key: 'lencos', name: 'Lenços umedecidos', section: 'Higiene e limpeza', qty: 1, per: 'casa', unit: 'pacote', src: 'rgkit' },
  { key: 'lixo', name: 'Sacos de lixo e lacres', section: 'Higiene e limpeza', qty: 1, per: 'casa', unit: 'rolo', src: 'rgkit' },
  { key: 'cloro', name: 'Hipoclorito 2,5% ou água sanitária sem perfume (2,0 a 2,5%)', section: 'Higiene e limpeza', qty: 1, per: 'casa', unit: 'frasco', src: 'ms', tip: 'Para tratar água: 2 gotas por litro, esperar 30 min.' },
  { key: 'descart', name: 'Pratos, copos, talheres descartáveis e papel toalha', section: 'Higiene e limpeza', qty: 1, per: 'casa', unit: 'kit', src: 'dcpr' },
  { key: 'mascara', name: 'Máscara contra poeira', section: 'Higiene e limpeza', qty: 1, per: 'pessoa', unit: 'un', src: 'rgkit' },

  { key: 'cobertor', name: 'Cobertor ou saco de dormir', section: 'Abrigo e ferramentas', qty: 1, per: 'pessoa', unit: 'un', src: 'dcpr' },
  { key: 'apito', name: 'Apito para pedir ajuda', section: 'Abrigo e ferramentas', qty: 1, per: 'casa', unit: 'un', src: 'rgkit' },
  { key: 'abridor', name: 'Abridor de latas manual', section: 'Abrigo e ferramentas', qty: 1, per: 'casa', unit: 'un', src: 'rgkit' },
  { key: 'plastico', name: 'Lona ou plástico, fita adesiva e tesoura', section: 'Abrigo e ferramentas', qty: 1, per: 'casa', unit: 'kit', src: 'rgkit' },
  { key: 'alicate', name: 'Alicate ou chave inglesa (fechar gás e registro)', section: 'Abrigo e ferramentas', qty: 1, per: 'casa', unit: 'un', src: 'rgkit' },
  { key: 'sacolas', name: 'Sacolas e filme plástico', section: 'Abrigo e ferramentas', qty: 1, per: 'casa', unit: 'kit', src: 'dcpr' },
  { key: 'mapa', name: 'Mapa da cidade impresso', section: 'Abrigo e ferramentas', qty: 1, per: 'casa', unit: 'un', src: 'rgkit' },
  { key: 'oculos', name: 'Óculos de reserva (de quem usa)', section: 'Abrigo e ferramentas', qty: 0, per: 'casa', unit: 'un', src: 'dcpr', tip: 'Ajuste a meta para quantas pessoas usam óculos.' },

  { key: 'docs', name: 'Cópias dos documentos em saco plástico fechado', section: 'Documentos e dinheiro', qty: 1, per: 'casa', unit: 'pasta', src: 'rgkit' },
  { key: 'receitas', name: 'Cópias das receitas dos remédios', section: 'Documentos e dinheiro', qty: 1, per: 'casa', unit: 'pasta', src: 'dcpr', tip: 'Principalmente de remédios controlados.' },
  { key: 'dinheiro', name: 'Dinheiro em espécie, em notas pequenas', section: 'Documentos e dinheiro', qty: 1, per: 'casa', unit: 'reserva', src: 'dcpr', tip: 'Sem energia, cartão e Pix podem não funcionar.' },

  { key: 'bebe-comida', name: 'Fórmula pronta ou comida que o bebê já come', section: 'Bebês', qty: 1, per: 'bebe-dia', unit: 'dias', src: 'rgkit', needs: 'bebe', tip: 'Prefira fórmula pronta para beber; se precisar preparar, use água tratada ou fervida.' },
  { key: 'fraldas', name: 'Fraldas', section: 'Bebês', qty: 6, per: 'bebe-dia', unit: 'un', src: 'app', needs: 'bebe' },
  { key: 'mamadeira', name: 'Mamadeira', section: 'Bebês', qty: 1, per: 'bebe', unit: 'un', src: 'rgkit', needs: 'bebe' },
  { key: 'pomada', name: 'Pomada para assadura', section: 'Bebês', qty: 1, per: 'casa', unit: 'un', src: 'rgkit', needs: 'bebe' },

  { key: 'racao', name: 'Ração em pote fechado', section: 'Pets', qty: 1, per: 'pet-dia', unit: 'dias', src: 'rgkit', needs: 'pet' },
];

export const FOOD_IDEAS = [
  'Sardinha, atum ou carne em lata',
  'Milho, ervilha, feijão ou seleta em lata',
  'Frutas em calda',
  'Biscoito água e sal ou de maisena',
  'Aveia, granola ou flocos de milho',
  'Leite em pó ou leite de caixinha (UHT)',
  'Amendoim, paçoca e pasta de amendoim',
  'Rapadura, banana-passa e uva-passa',
  'Barra de cereal',
  'Arroz, feijão e macarrão, só se tiver gás e água a mais para cozinhar',
];

export const FOOD_TIPS = [
  'Prefira o que dá para comer direto da embalagem, sem fogo e sem geladeira.',
  'A tabela nutricional do rótulo diz as calorias: valor energético da porção × porções da embalagem.',
  'Arroz, feijão e farinha duram mais em garrafa PET seca e bem fechada ou pote com tampa: bicho e umidade não entram.',
  'Guarde em lugar fresco, seco e escuro, longe do chão.',
  'Rodízio: use primeiro o que vence primeiro e reponha.',
  'Não coma de lata estufada, amassada ou enferrujada.',
  'Compre só o que a família já come.',
];

export const WATER_TIPS = [
  'Garrafa PET de água ou refrigerante serve: lave com detergente, enxágue bem e encha com água tratada.',
  'Feche bem, escreva a data na garrafa e guarde em lugar fresco e escuro.',
  'Água enchida em casa: troque a cada 6 meses. Água comprada: deixe lacrada e siga a validade.',
  'Para tratar água duvidosa: filtre ou coe, pingue 2 gotas de hipoclorito 2,5% por litro e espere 30 minutos. Beba em até 24 h.',
  'Sem hipoclorito: ferva por 5 minutos, deixe esfriar e chacoalhe antes de beber.',
  'Não troque água por refrigerante, café ou bebida alcoólica.',
];

export const MED_NOTE =
  'Converse com o médico ou o farmacêutico antes de montar reserva de remédios de uso contínuo. O Estoa só ajuda a contar o que a família já usa; não indica remédio nem dose.';
