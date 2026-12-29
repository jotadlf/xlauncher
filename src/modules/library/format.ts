import type { ZimBook } from '../../native/library';

export function bytes(n: number): string {
  if (!n) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 })} ${u[i]}`;
}

export function count(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (n >= 1e3) return `${Math.round(n / 1e3).toLocaleString('pt-BR')} mil`;
  return String(n);
}

const LANGS: Record<string, string> = {
  por: 'Português', eng: 'Inglês', spa: 'Espanhol', fra: 'Francês', deu: 'Alemão', ita: 'Italiano',
  pt: 'Português', en: 'Inglês', es: 'Espanhol', mul: 'Vários idiomas',
};

export function lang(code: string): string {
  return code.split(',').map((c) => LANGS[c.trim()] ?? c.trim()).filter(Boolean).join(', ');
}

/** Grupo automático de um livro, pelo nome do arquivo e categoria do Kiwix. */
export const GROUPS = [
  { id: 'enc', title: 'Enciclopédias', test: /^wikipedia|^vikidia|^wikinews/ },
  { id: 'dic', title: 'Dicionários', test: /^wiktionary|^wikiquote|dictionary|dicionario/ },
  { id: 'liv', title: 'Livros', test: /^gutenberg|^wikibooks|^wikisource|^libretexts|book/ },
  { id: 'est', title: 'Estudo', test: /^wikiversity|^phet|^khan|^openstax|^edu|^mdn|^devdocs|^freecodecamp|^ifixit/ },
  { id: 'via', title: 'Viagem e mapas', test: /^wikivoyage|^openstreetmap/ },
  { id: 'qa', title: 'Perguntas e respostas', test: /stackexchange|stack_exchange|stackoverflow|^superuser|^askubuntu|^serverfault|^mathoverflow/ },
  { id: 'sau', title: 'Saúde e sobrevivência', test: /^wikem|^medline|^mdwiki|health|medic|survival|^zimgit-(medicine|post-disaster|water|food)/ },
  { id: 'vid', title: 'Vídeos e cursos', test: /^ted|youtube|^voa|^crashcourse|video/ },
] as const;

export const OTHER = 'Outros';

export function autoGroup(b: Pick<ZimBook, 'name' | 'category' | 'fileName' | 'tags'>): string {
  const key = [b.name, b.category, b.fileName].join(' ').toLowerCase();
  for (const g of GROUPS) if (g.test.test(key)) return g.title;
  const t = b.tags.toLowerCase();
  if (t.includes('_category:wikipedia')) return 'Enciclopédias';
  if (t.includes('_category:gutenberg')) return 'Livros';
  if (t.includes('_category:ted') || t.includes('_videos:yes')) return 'Vídeos e cursos';
  return OTHER;
}

/** Ordem das seções na página inicial. */
export function groupOrder(title: string): number {
  const i = GROUPS.findIndex((g) => g.title === title);
  return i < 0 ? (title === OTHER ? 999 : 500) : i;
}
