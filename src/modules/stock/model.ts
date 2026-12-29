import { GROUPS, ITEMS, SOON_DAYS, WATER, type Group, type ItemDef } from './data';

/** Todo registro guarda quando e em qual aparelho foi mudado pela última vez. */
export interface Base {
  id: string;
  updatedAt: number;
  by: string;
  deleted?: boolean;
}

export interface House extends Base {
  kind: 'casa';
  groups: Record<Group, number>;
  pets: number;
  petWater: number;
  days: number;
  hot: boolean;
}

export interface WaterLot extends Base {
  kind: 'agua';
  name: string;
  count: number;
  liters: number;
  home: boolean;
  expiry?: string; // AAAA-MM-DD
}

export interface FoodLot extends Base {
  kind: 'comida';
  name: string;
  count: number;
  kcal: number; // por unidade
  expiry?: string;
}

/** Item da lista: o que tem e, se mudou, a meta. Itens próprios têm nome. */
export interface ItemRec extends Base {
  kind: 'item';
  key: string;
  have: number;
  target?: number;
  name?: string;
  section?: string;
  expiry?: string;
  /** Item sugerido que a pessoa tirou da lista (não conta no que falta). */
  hidden?: boolean;
}

export interface Med extends Base {
  kind: 'remedio';
  name: string;
  who: string;
  unit: string;
  perDay: number;
  have: number;
  reserveDays: number;
  expiry?: string;
}

export type Rec = House | WaterLot | FoodLot | ItemRec | Med;
export type Records = Record<string, Rec>;

export const HOUSE_ID = 'casa';

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function defaultHouse(by: string): House {
  return {
    id: HOUSE_ID, kind: 'casa', updatedAt: 0, by,
    groups: { bebe: 0, crianca: 0, jovem: 0, adulto: 2, idoso: 0 },
    pets: 0, petWater: WATER.petDefault, days: 3, hot: false,
  };
}

/** O mais novo vence; empate decide pelo aparelho, igual nos dois lados. */
export function newer(a: Rec | undefined, b: Rec | undefined): Rec | undefined {
  if (!a) return b;
  if (!b) return a;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return a.by >= b.by ? a : b;
}

export function merge(...sets: Records[]): Records {
  const out: Records = {};
  for (const set of sets)
    for (const r of Object.values(set)) {
      if (!r || typeof r.id !== 'string' || typeof r.updatedAt !== 'number') continue;
      out[r.id] = newer(out[r.id], r)!;
    }
  return out;
}

export function sameRecords(a: Records, b: Records) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => b[k] && b[k].updatedAt === a[k].updatedAt && b[k].by === a[k].by);
}

export const live = <T extends Rec>(recs: Records, kind: T['kind']) =>
  Object.values(recs).filter((r): r is T => r.kind === kind && !r.deleted);

// ---------- datas ----------

export function today() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function daysUntil(expiry?: string) {
  if (!expiry) return Infinity;
  const [y, m, d] = expiry.split('-').map(Number);
  if (!y || !m || !d) return Infinity;
  return Math.round((new Date(y, m - 1, d).getTime() - today().getTime()) / 86400000);
}

export type ExpState = 'ok' | 'soon' | 'expired' | 'none';
export function expState(expiry?: string): ExpState {
  const n = daysUntil(expiry);
  if (n === Infinity) return 'none';
  if (n < 0) return 'expired';
  if (n <= SOON_DAYS) return 'soon';
  return 'ok';
}

export function addMonths(months: number) {
  const d = today();
  d.setMonth(d.getMonth() + months);
  return isoDate(d);
}

export function isoDate(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function brDate(expiry?: string) {
  if (!expiry) return '';
  const [y, m, d] = expiry.split('-');
  return `${d}/${m}/${y}`;
}

// ---------- contas ----------

export function people(h: House) {
  return GROUPS.reduce((s, g) => s + (h.groups[g.id] || 0), 0);
}

export function waterPerDay(h: House) {
  const n = people(h);
  const drink = n * WATER.drink * (h.hot ? 2 : 1);
  const hygiene = n * WATER.hygiene;
  const pets = (h.pets || 0) * (h.petWater || 0);
  return { drink, hygiene, pets, total: drink + hygiene + pets };
}

export function kcalPerDay(h: House) {
  return GROUPS.reduce((s, g) => s + (h.groups[g.id] || 0) * g.kcal, 0);
}

export function itemTarget(def: ItemDef, h: House, rec?: ItemRec) {
  if (rec?.target !== undefined) return rec.target;
  const n = people(h);
  const bebes = h.groups.bebe || 0;
  const pets = h.pets || 0;
  if (def.needs === 'bebe' && !bebes) return 0;
  if (def.needs === 'pet' && !pets) return 0;
  switch (def.per) {
    case 'pessoa': return def.qty * n;
    case 'bebe': return def.qty * bebes;
    case 'bebe-dia': return def.qty * bebes * h.days;
    case 'pet-dia': return def.qty * pets * h.days;
    default: return def.qty;
  }
}

/** Itens da lista (fixos + próprios), com meta e o que tem. */
export function itemRows(recs: Records, h: House) {
  const byKey = new Map<string, ItemRec>();
  for (const r of live<ItemRec>(recs, 'item')) byKey.set(r.key, r);
  const rows = ITEMS.map((def) => {
    const rec = byKey.get(def.key);
    return { def, rec, key: def.key, name: def.name, section: def.section, have: rec?.have ?? 0, target: itemTarget(def, h, rec), custom: false };
  }).filter((r) => !r.rec?.hidden && (!r.def.needs || r.target > 0 || r.have > 0));
  for (const rec of byKey.values()) {
    if (ITEMS.some((d) => d.key === rec.key)) continue;
    rows.push({
      def: undefined as unknown as ItemDef, rec, key: rec.key, name: rec.name || 'Item', section: rec.section || 'Meus itens',
      have: rec.have, target: rec.target ?? 1, custom: true,
    });
  }
  return rows;
}

export type ItemRow = ReturnType<typeof itemRows>[number];

/** Itens sugeridos que a pessoa tirou da lista. */
export function hiddenItems(recs: Records) {
  const hidden = new Set(live<ItemRec>(recs, 'item').filter((r) => r.hidden).map((r) => r.key));
  return ITEMS.filter((d) => hidden.has(d.key));
}

export function summary(recs: Records, h: House) {
  const w = waterPerDay(h);
  const waterLots = live<WaterLot>(recs, 'agua');
  const waterOk = waterLots.filter((l) => expState(l.expiry) !== 'expired').reduce((s, l) => s + l.count * l.liters, 0);
  const waterGoal = w.total * h.days;

  const kday = kcalPerDay(h);
  const foodLots = live<FoodLot>(recs, 'comida');
  const kcalOk = foodLots.filter((l) => expState(l.expiry) !== 'expired').reduce((s, l) => s + l.count * l.kcal, 0);
  const kcalGoal = kday * h.days;

  const rows = itemRows(recs, h);
  const itemsGoal = rows.filter((r) => r.target > 0);
  const itemsDone = itemsGoal.filter((r) => r.have >= r.target);

  const meds = live<Med>(recs, 'remedio');
  const medsShort = meds.filter((m) => m.perDay > 0 && m.have < m.perDay * m.reserveDays);

  const dated: { name: string; where: string; expiry: string; state: ExpState }[] = [];
  for (const l of waterLots) if (l.expiry) dated.push({ name: l.name, where: 'Água', expiry: l.expiry, state: expState(l.expiry) });
  for (const l of foodLots) if (l.expiry) dated.push({ name: l.name, where: 'Comida', expiry: l.expiry, state: expState(l.expiry) });
  for (const m of meds) if (m.expiry) dated.push({ name: m.name, where: 'Remédios', expiry: m.expiry, state: expState(m.expiry) });
  for (const r of rows) if (r.rec?.expiry && r.have > 0) dated.push({ name: r.name, where: 'Itens', expiry: r.rec.expiry, state: expState(r.rec.expiry) });
  const alerts = dated.filter((d) => d.state === 'soon' || d.state === 'expired').sort((a, b) => a.expiry.localeCompare(b.expiry));

  return {
    water: { perDay: w, goal: waterGoal, have: waterOk, missing: Math.max(0, waterGoal - waterOk) },
    food: { perDay: kday, goal: kcalGoal, have: kcalOk, missing: Math.max(0, kcalGoal - kcalOk), days: kday ? kcalOk / kday : 0 },
    items: { total: itemsGoal.length, done: itemsDone.length, missing: itemsGoal.filter((r) => r.have < r.target) },
    meds: { total: meds.length, short: medsShort },
    alerts,
  };
}

export const fmt = (n: number, dec = 0) =>
  n.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: dec });

/** Lista de compras em texto simples. */
export function shoppingList(recs: Records, h: House) {
  const s = summary(recs, h);
  const out: string[] = [`Estoque da casa: falta para ${h.days} dias`];
  if (s.water.missing > 0) out.push(`- Água: ${fmt(Math.ceil(s.water.missing))} litros`);
  if (s.food.missing > 0) out.push(`- Comida não perecível: ${fmt(Math.ceil(s.food.missing / 100) * 100)} kcal (cerca de ${fmt(s.food.missing / s.food.perDay, 1)} dias da casa)`);
  for (const r of s.items.missing) out.push(`- ${r.name}: ${fmt(r.target - r.have)}`);
  for (const m of s.meds.short) out.push(`- ${m.name}${m.who ? ` (${m.who})` : ''}: ${fmt(m.perDay * m.reserveDays - m.have)} ${m.unit}`);
  if (out.length === 1) out.push('- Nada. Estoque completo.');
  return out.join('\n');
}
