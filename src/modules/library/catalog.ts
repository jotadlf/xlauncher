/** Catálogo oficial do Kiwix (OPDS v2), lido como XML. */
export interface CatalogEntry {
  id: string;
  title: string;
  summary: string;
  language: string;
  name: string;
  flavour: string;
  category: string;
  tags: string;
  articles: number;
  media: number;
  size: number;
  url: string;
  icon: string | null;
  updated: string;
  fileName: string;
}

export function parseCatalog(xml: string, base: string): CatalogEntry[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const out: CatalogEntry[] = [];
  const txt = (e: Element, tag: string) => e.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '';
  for (const e of Array.from(doc.getElementsByTagName('entry'))) {
    let url = '';
    let size = 0;
    let icon: string | null = null;
    for (const l of Array.from(e.getElementsByTagName('link'))) {
      const rel = l.getAttribute('rel') ?? '';
      const href = l.getAttribute('href') ?? '';
      if (rel.includes('acquisition') && (l.getAttribute('type') ?? '').includes('zim')) {
        url = href.replace(/\.meta4$/, '');
        size = Number(l.getAttribute('length') ?? 0);
      } else if (rel.includes('image/thumbnail') && href) {
        icon = new URL(href, base).toString();
      }
    }
    if (!url) continue;
    out.push({
      id: txt(e, 'id').replace(/^urn:uuid:/, ''),
      title: txt(e, 'title'),
      summary: txt(e, 'summary'),
      language: txt(e, 'language'),
      name: txt(e, 'name'),
      flavour: txt(e, 'flavour'),
      category: txt(e, 'category'),
      tags: txt(e, 'tags'),
      articles: Number(txt(e, 'articleCount') || 0),
      media: Number(txt(e, 'mediaCount') || 0),
      size,
      url,
      icon,
      updated: txt(e, 'updated').slice(0, 10),
      fileName: url.split('/').pop() ?? '',
    });
  }
  return out;
}

/** Variante legível: "sem imagens", "só introdução" etc. */
export function flavourLabel(f: string): string {
  const parts: string[] = [];
  if (f.includes('maxi')) parts.push('completo');
  if (f.includes('nopic')) parts.push('sem imagens');
  if (f.includes('mini')) parts.push('só introdução');
  if (f.includes('novid')) parts.push('sem vídeos');
  if (f.includes('top')) parts.push('artigos principais');
  return parts.join(' · ');
}
