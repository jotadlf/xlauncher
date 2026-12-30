import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { takeSection } from '../../settingsLink';
import {
  FOOD_IDEAS, FOOD_TIPS, GROUPS, MED_NOTE, PERIODS, SOURCES, WATER, WATER_TIPS, sourceIndex,
} from './data';
import {
  addMonths, brDate, expState, fmt, hiddenItems, itemRows, kcalPerDay, live, newId, people, shoppingList, summary,
  waterPerDay, type FoodLot, type House, type ItemRec, type ItemRow, type Med, type WaterLot,
} from './model';
import { useStock } from './useStock';
import { StockShare } from './StockShare';
import './stock.css';

type Tab = 'estoque' | 'resumo';
type View = 'agua' | 'comida' | 'itens' | 'remedios' | 'casa' | 'partilhar' | 'fontes';
const VIEW_TITLE: Record<View, string> = {
  agua: 'Água', comida: 'Comida', itens: 'Itens do kit', remedios: 'Remédios',
  casa: 'Casa e período', partilhar: 'Compartilhar', fontes: 'Fontes',
};

/** Número da fonte, como [3]; toca e abre as Fontes. */
function Src({ id, go }: { id: string; go: (v: View) => void }) {
  return (
    <button className="st-src" onClick={() => go('fontes')} title="Ver fonte">
      [{sourceIndex(id)}]
    </button>
  );
}

function num(v: string) {
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function NumInput({ value, onChange, step = 1, min = 0, width }: { value: number; onChange: (n: number) => void; step?: number; min?: number; width?: number }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(String(value).replace('.', ',')), [value]);
  return (
    <span className="st-num">
      <button data-nav onClick={() => onChange(Math.max(min, +(value - step).toFixed(2)))} aria-label="Menos">−</button>
      <input
        inputMode="decimal"
        value={txt}
        style={width ? { width } : undefined}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={() => onChange(Math.max(min, num(txt)))}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <button data-nav onClick={() => onChange(+(value + step).toFixed(2))} aria-label="Mais">+</button>
    </span>
  );
}

function Bar({ have, goal }: { have: number; goal: number }) {
  const p = goal > 0 ? Math.min(100, (have / goal) * 100) : have > 0 ? 100 : 0;
  return (
    <div className="st-bar">
      <div className={'st-bar-fill' + (p >= 100 ? ' full' : '')} style={{ width: `${p}%` }} />
    </div>
  );
}

function Exp({ expiry }: { expiry?: string }) {
  if (!expiry) return null;
  const s = expState(expiry);
  const txt = s === 'expired' ? `venceu ${brDate(expiry)}` : s === 'soon' ? `vence ${brDate(expiry)}` : `validade ${brDate(expiry)}`;
  return <span className={'st-exp ' + s}>{txt}</span>;
}

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="st-section">
      <h2>
        <span>{title}</span>
        {right}
      </h2>
      {children}
    </section>
  );
}

/** Bloco fechado por padrão: o secundário fica guardado, não apagado. */
function Fold({ title, children, open: start = false }: { title: string; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(start);
  return (
    <section className="st-fold">
      <button className="st-fold-head" data-nav onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{title}</span>
        <i>{open ? '−' : '+'}</i>
      </button>
      {open && <div className="st-fold-body">{children}</div>}
    </section>
  );
}

function Tips({ list }: { list: string[] }) {
  return (
    <ul className="st-tips">
      {list.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

export function StockScreen({ onClose }: { onClose: () => void }) {
  const st = useStock();
  const { house } = st;
  const [tab, setTab] = useState<Tab>('estoque');
  const [view, setView] = useState<View | null>(() => (takeSection('stock') ? 'casa' : null));

  useEffect(() => {
    const onBack = (e: Event) => {
      if (view) {
        e.preventDefault();
        setView(null);
      } else if (tab !== 'estoque') {
        e.preventDefault();
        setTab('estoque');
      }
    };
    window.addEventListener('estoaback', onBack);
    return () => window.removeEventListener('estoaback', onBack);
  }, [tab, view]);

  const setHouse = (h: Partial<House>) => st.put({ ...house, ...h });
  const go = (v: View) => setView(v);

  return (
    <div className="panel st">
      <div className="panel-head">
        <div className="panel-title">{view ? VIEW_TITLE[view] : 'Estoque'}</div>
        <button className="text-btn" data-nav onClick={view ? () => setView(null) : onClose}>
          {view ? 'Voltar' : 'Fechar'}
        </button>
      </div>
      {!view && (
        <div className="st-tabs">
          <button data-nav className={'st-tab' + (tab === 'estoque' ? ' on' : '')} onClick={() => setTab('estoque')}>Estoque</button>
          <button data-nav className={'st-tab' + (tab === 'resumo' ? ' on' : '')} onClick={() => setTab('resumo')}>Resumo</button>
        </div>
      )}
      <div className="st-body">
        {!view && tab === 'estoque' && <Home st={st} go={go} />}
        {!view && tab === 'resumo' && <Summary st={st} go={go} />}
        {view === 'casa' && <HouseTab house={house} set={setHouse} go={go} />}
        {view === 'agua' && <WaterTab st={st} go={go} />}
        {view === 'comida' && <FoodTab st={st} go={go} />}
        {view === 'itens' && <ItemsTab st={st} go={go} />}
        {view === 'remedios' && <MedsTab st={st} />}
        {view === 'partilhar' && <StockShare lastPeer={st.lastPeer} fileError={st.fileError} onSynced={st.pull} />}
        {view === 'fontes' && <SourcesTab />}
      </div>
    </div>
  );
}

type St = ReturnType<typeof useStock>;

/** Quanto falta (0 a 1) em cada área, com o texto curto de cada uma. */
function areas(s: ReturnType<typeof summary>, days: number) {
  const pct = (have: number, goal: number) => (goal > 0 ? Math.max(0, Math.min(1, 1 - have / goal)) : 0);
  const medsOk = s.meds.total - s.meds.short.length;
  return [
    {
      id: 'agua' as View, label: 'Água', goal: s.water.goal, miss: pct(s.water.have, s.water.goal),
      status: s.water.goal ? (s.water.missing > 0 ? `faltam ${fmt(Math.ceil(s.water.missing))} L` : 'completo') : 'cadastre a casa',
      have: s.water.have, of: s.water.goal,
    },
    {
      id: 'comida' as View, label: 'Comida', goal: s.food.goal, miss: pct(s.food.have, s.food.goal),
      status: s.food.goal ? (s.food.missing > 0 ? `${fmt(s.food.days, 1)} de ${days} dias` : 'completo') : 'cadastre a casa',
      have: s.food.have, of: s.food.goal,
    },
    {
      id: 'itens' as View, label: 'Itens do kit', goal: s.items.total, miss: pct(s.items.done, s.items.total),
      status: s.items.missing.length ? `faltam ${s.items.missing.length} de ${s.items.total}` : 'completo',
      have: s.items.done, of: s.items.total,
    },
    {
      id: 'remedios' as View, label: 'Remédios', goal: s.meds.total, miss: pct(medsOk, s.meds.total),
      status: s.meds.total ? (s.meds.short.length ? `${s.meds.short.length} abaixo da reserva` : 'completo') : 'nenhum cadastrado',
      have: medsOk, of: s.meds.total,
    },
  ];
}

// ---------- Estoque (tela inicial) ----------

function Home({ st, go }: { st: St; go: (v: View) => void }) {
  const { recs, house } = st;
  const s = useMemo(() => summary(recs, house), [recs, house]);
  const n = people(house);
  const list = areas(s, house.days);

  return (
    <>
      <button className="st-house" data-nav onClick={() => go('casa')}>
        {n} {n === 1 ? 'pessoa' : 'pessoas'}
        {house.pets ? ` · ${house.pets} ${house.pets === 1 ? 'pet' : 'pets'}` : ''} · {house.days} dias
        <i>›</i>
      </button>

      <div className="st-areas">
        {list.map((a) => {
          const ok = a.goal > 0 && a.miss === 0;
          return (
            <button key={a.id} className="st-area" data-nav onClick={() => go(a.id)}>
              <div className="st-area-head">
                <b>{a.label}</b>
                <span className={ok ? 'ok' : a.goal ? 'miss' : ''}>{ok ? '✓ completo' : a.status}</span>
              </div>
              {a.goal > 0 && <Bar have={a.have} goal={a.of} />}
            </button>
          );
        })}
      </div>

      {s.alerts.length > 0 && (
        <p className="st-alert-line">
          {s.alerts.length} {s.alerts.length === 1 ? 'coisa vencendo' : 'coisas vencendo'} · veja no Resumo
        </p>
      )}

      <div className="st-links">
        <button className="text-btn" data-nav onClick={() => go('partilhar')}>Compartilhar</button>
        <button className="text-btn" data-nav onClick={() => go('fontes')}>Fontes</button>
      </div>
    </>
  );
}

// ---------- Resumo ----------

function MissBar({ label, miss, note, onClick }: { label: string; miss: number; note: string; onClick?: () => void }) {
  const p = Math.round(miss * 100);
  return (
    <button className="st-chart-row" data-nav onClick={onClick} disabled={!onClick}>
      <div className="st-chart-label">
        <span>{label}</span>
        <b>{p === 0 ? 'ok' : `${p}%`}</b>
      </div>
      <div className="st-chart-track">
        <div className={'st-chart-fill' + (p >= 100 ? ' all' : p >= 50 ? ' half' : '')} style={{ width: `${p}%` }} />
      </div>
      {note && <small>{note}</small>}
    </button>
  );
}

function Summary({ st, go }: { st: St; go: (v: View) => void }) {
  const { recs, house } = st;
  const s = useMemo(() => summary(recs, house), [recs, house]);
  const [copied, setCopied] = useState(false);
  const list = areas(s, house.days).filter((a) => a.goal > 0);
  const ready = list.length ? Math.round((list.reduce((t, a) => t + (1 - a.miss), 0) / list.length) * 100) : 0;
  const byArea = [...list].sort((a, b) => b.miss - a.miss);

  const items = itemRows(recs, house)
    .filter((r) => r.target > 0 && r.have < r.target)
    .map((r) => ({ r, miss: 1 - r.have / r.target }))
    .sort((a, b) => b.miss - a.miss || a.r.name.localeCompare(b.r.name, 'pt-BR'));
  const meds = s.meds.short.map((m) => {
    const need = m.perDay * m.reserveDays;
    return { m, need, miss: need > 0 ? 1 - m.have / need : 0 };
  });
  const top = [
    ...items.map((x) => ({ key: 'i' + x.r.key, label: x.r.name, miss: x.miss, note: `tem ${fmt(x.r.have)} de ${fmt(x.r.target)}`, view: 'itens' as View })),
    ...meds.map((x) => ({ key: 'm' + x.m.id, label: x.m.name, miss: x.miss, note: `faltam ${fmt(x.need - x.m.have, 1)} ${x.m.unit}`, view: 'remedios' as View })),
  ].sort((a, b) => b.miss - a.miss).slice(0, 6);

  const copy = async () => {
    const txt = shoppingList(recs, house);
    try {
      await navigator.clipboard.writeText(txt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <div className="st-ready">
        <b>{ready}%</b>
        <span>pronto para {house.days} dias</span>
        <Bar have={ready} goal={100} />
      </div>

      <Section title="O que mais falta">
        <div className="st-chart">
          {byArea.map((a) => (
            <MissBar key={a.id} label={a.label} miss={a.miss} note={a.miss > 0 ? a.status : ''} onClick={() => go(a.id)} />
          ))}
        </div>
      </Section>

      {top.length > 0 && (
        <Section title="Itens que mais faltam">
          <div className="st-chart">
            {top.map((t) => (
              <MissBar key={t.key} label={t.label} miss={t.miss} note={t.note} onClick={() => go(t.view)} />
            ))}
          </div>
        </Section>
      )}

      {s.alerts.length > 0 && (
        <Section title="Vencendo">
          <div className="st-list">
            {s.alerts.map((a, i) => (
              <div className="st-row" key={i}>
                <div className="st-row-text"><b>{a.name}</b><small>{a.where}</small></div>
                <Exp expiry={a.expiry} />
              </div>
            ))}
          </div>
        </Section>
      )}

      <button className="st-cta ghost" data-nav onClick={copy}>{copied ? 'Copiado' : 'Copiar lista de compras'}</button>
    </>
  );
}

// ---------- Casa ----------

function HouseTab({ house, set, go }: { house: House; set: (h: Partial<House>) => void; go: (v: View) => void }) {
  const w = waterPerDay(house);
  const k = kcalPerDay(house);
  const [custom, setCustom] = useState(!PERIODS.some((p) => p.days === house.days));
  return (
    <>
      <Section title="Quem mora na casa">
        <div className="st-list">
          {GROUPS.map((g) => (
            <div className="st-row" key={g.id}>
              <div className="st-row-text">
                <b>{g.label}</b>
                <small>
                  {g.ages}
                  {g.kcal ? <> · {fmt(g.kcal)} kcal/dia <Src id={g.src} go={go} /></> : <> · comida do bebê na lista de itens <Src id="rgkit" go={go} /></>}
                </small>
              </div>
              <NumInput value={house.groups[g.id] || 0} onChange={(v) => set({ groups: { ...house.groups, [g.id]: Math.round(v) } })} />
            </div>
          ))}
          <div className="st-row">
            <div className="st-row-text"><b>Pets</b><small>Cães, gatos e outros</small></div>
            <NumInput value={house.pets || 0} onChange={(v) => set({ pets: Math.round(v) })} />
          </div>
          {house.pets > 0 && (
            <div className="st-row">
              <div className="st-row-text"><b>Água por pet</b><small>litros por dia <Src id="app" go={go} />; ajuste ao porte</small></div>
              <NumInput value={house.petWater} step={0.5} onChange={(v) => set({ petWater: v })} />
            </div>
          )}
        </div>
      </Section>

      <Section title="Por quanto tempo">
        <div className="st-chips">
          {PERIODS.map((p) => (
            <button key={p.days} data-nav className={'st-chip' + (!custom && house.days === p.days ? ' on' : '')} onClick={() => { setCustom(false); set({ days: p.days }); }}>
              {p.label}
            </button>
          ))}
          <button data-nav className={'st-chip' + (custom ? ' on' : '')} onClick={() => setCustom(true)}>Outro</button>
        </div>
        {custom && (
          <div className="st-row" style={{ marginTop: 8 }}>
            <div className="st-row-text"><b>Dias</b></div>
            <NumInput value={house.days} min={1} onChange={(v) => set({ days: Math.max(1, Math.round(v)) })} />
          </div>
        )}
        <p className="st-hint">3 dias (72 horas) é o mínimo recomendado pela Defesa Civil <Src id="dcn" go={go} />.</p>
      </Section>

      <Section title="Calor forte">
        <button className="st-row st-toggle" data-nav onClick={() => set({ hot: !house.hot })}>
          <div className="st-row-text"><b>Dobrar a água de beber</b><small>Em calor muito forte a necessidade pode dobrar <Src id="rgwater" go={go} /></small></div>
          <span className={'st-switch' + (house.hot ? ' on' : '')} />
        </button>
      </Section>

      <Section title="Meta por dia">
        <div className="st-list">
          <div className="st-row"><div className="st-row-text"><b>Água para beber</b><small>{fmt(WATER.drink)} L por pessoa <Src id="dcpr" go={go} />{house.hot ? ', dobrado pelo calor' : ''}</small></div><b>{fmt(w.drink, 1)} L</b></div>
          <div className="st-row"><div className="st-row-text"><b>Água para higiene</b><small>{fmt(WATER.hygiene, 1)} L por pessoa, para chegar a {fmt(WATER.total, 1)} L no total <Src id="rgkit" go={go} /></small></div><b>{fmt(w.hygiene, 1)} L</b></div>
          {w.pets > 0 && <div className="st-row"><div className="st-row-text"><b>Água dos pets</b></div><b>{fmt(w.pets, 1)} L</b></div>}
          <div className="st-row"><div className="st-row-text"><b>Comida</b><small>soma das calorias de cada pessoa</small></div><b>{fmt(k)} kcal</b></div>
        </div>
      </Section>
    </>
  );
}

// ---------- Água ----------

function WaterTab({ st, go }: { st: St; go: (v: View) => void }) {
  const { recs, house } = st;
  const s = summary(recs, house);
  const lots = live<WaterLot>(recs, 'agua').sort((a, b) => (a.expiry ?? '9').localeCompare(b.expiry ?? '9'));
  const [adding, setAdding] = useState<WaterLot | null>(null);
  const blank = (home: boolean): WaterLot => ({
    id: newId(), kind: 'agua', updatedAt: 0, by: st.by, name: home ? 'Garrafa PET enchida em casa' : 'Galão de água mineral',
    count: 1, liters: home ? 2 : 5, home, expiry: home ? addMonths(6) : undefined,
  });

  return (
    <>
      <div className="st-goal">
        <div className="st-card-head"><span>Meta de {house.days} dias</span><b>{fmt(s.water.have)} / {fmt(s.water.goal)} L</b></div>
        <Bar have={s.water.have} goal={s.water.goal} />
        <small>{s.water.missing > 0 ? `Faltam ${fmt(Math.ceil(s.water.missing))} L (${fmt(Math.ceil(s.water.missing / 2))} garrafas de 2 L)` : 'Completo'}</small>
      </div>

      {adding ? (
        <LotForm
          title="Água"
          lot={adding}
          fields={(l, set) => (
            <>
              <Field label="O que é"><input value={l.name} onChange={(e) => set({ ...l, name: e.target.value })} /></Field>
              <Field label="Quantas"><NumInput value={l.count} onChange={(v) => set({ ...l, count: Math.round(v) })} /></Field>
              <Field label="Litros cada"><NumInput value={l.liters} step={0.5} onChange={(v) => set({ ...l, liters: v })} /></Field>
              <Field label="Validade"><input type="date" value={l.expiry ?? ''} onChange={(e) => set({ ...l, expiry: e.target.value || undefined })} /></Field>
              {l.home && <p className="st-hint">Enchida em casa: troque em 6 meses <Src id="rgwater" go={go} />.</p>}
            </>
          )}
          onSave={(l) => { st.put(l); setAdding(null); }}
          onCancel={() => setAdding(null)}
          onDelete={st.recs[adding.id] ? () => { st.remove(adding.id); setAdding(null); } : undefined}
        />
      ) : (
        <div className="st-actions">
          <button className="st-cta" data-nav onClick={() => setAdding(blank(true))}>+ Garrafa de casa</button>
          <button className="st-cta ghost" data-nav onClick={() => setAdding(blank(false))}>+ Água comprada</button>
        </div>
      )}

      <Section title="O que tenho">
        {lots.length ? (
          <div className="st-list">
            {lots.map((l) => (
              <button className="st-row" data-nav key={l.id} onClick={() => setAdding(l)}>
                <div className="st-row-text">
                  <b>{l.name}</b>
                  <small>{l.count} × {fmt(l.liters, 1)} L = {fmt(l.count * l.liters, 1)} L</small>
                </div>
                <Exp expiry={l.expiry} />
              </button>
            ))}
          </div>
        ) : (
          <p className="st-hint">Nada registrado ainda.</p>
        )}
      </Section>

      <Fold title="Como guardar a água">
        <Tips list={WATER_TIPS} />
        <p className="st-hint">Fontes: <Src id="rgwater" go={go} /> <Src id="ms" go={go} /></p>
      </Fold>
    </>
  );
}

// ---------- Comida ----------

function FoodTab({ st, go }: { st: St; go: (v: View) => void }) {
  const { recs, house } = st;
  const s = summary(recs, house);
  const lots = live<FoodLot>(recs, 'comida').sort((a, b) => (a.expiry ?? '9').localeCompare(b.expiry ?? '9'));
  const [adding, setAdding] = useState<FoodLot | null>(null);
  const blank = (name = ''): FoodLot => ({ id: newId(), kind: 'comida', updatedAt: 0, by: st.by, name, count: 1, kcal: 0 });

  return (
    <>
      <div className="st-goal">
        <div className="st-card-head"><span>Meta de {house.days} dias</span><b>{fmt(s.food.days, 1)} dias</b></div>
        <Bar have={s.food.have} goal={s.food.goal} />
        <small>
          {fmt(s.food.have)} de {fmt(s.food.goal)} kcal
          {s.food.missing > 0 ? ` · faltam ${fmt(Math.ceil(s.food.missing / 100) * 100)} kcal` : ''}
        </small>
      </div>

      {adding ? (
        <LotForm
          title="Comida"
          lot={adding}
          fields={(l, set) => (
            <>
              <Field label="O que é"><input value={l.name} placeholder="Ex.: sardinha em lata" onChange={(e) => set({ ...l, name: e.target.value })} /></Field>
              <Field label="Quantas embalagens"><NumInput value={l.count} onChange={(v) => set({ ...l, count: Math.round(v) })} /></Field>
              <Field label="Calorias de cada embalagem"><NumInput value={l.kcal} step={50} width={72} onChange={(v) => set({ ...l, kcal: Math.round(v) })} /></Field>
              <p className="st-hint">No rótulo: valor energético da porção × número de porções da embalagem.</p>
              <Field label="Validade"><input type="date" value={l.expiry ?? ''} onChange={(e) => set({ ...l, expiry: e.target.value || undefined })} /></Field>
            </>
          )}
          onSave={(l) => { st.put(l); setAdding(null); }}
          onCancel={() => setAdding(null)}
          onDelete={st.recs[adding.id] ? () => { st.remove(adding.id); setAdding(null); } : undefined}
        />
      ) : (
        <div className="st-actions one">
          <button className="st-cta" data-nav onClick={() => setAdding(blank())}>+ Registrar comida</button>
        </div>
      )}

      <Section title="O que tenho">
        {lots.length ? (
          <div className="st-list">
            {lots.map((l) => (
              <button className="st-row" data-nav key={l.id} onClick={() => setAdding(l)}>
                <div className="st-row-text">
                  <b>{l.name || 'Comida'}</b>
                  <small>{l.count} × {fmt(l.kcal)} kcal = {fmt(l.count * l.kcal)} kcal</small>
                </div>
                <Exp expiry={l.expiry} />
              </button>
            ))}
          </div>
        ) : (
          <p className="st-hint">Nada ainda.</p>
        )}
      </Section>

      <Fold title="Ideias baratas que duram">
        <div className="st-chips wrap">
          {FOOD_IDEAS.map((f) => (
            <button key={f} data-nav className="st-chip" onClick={() => setAdding(blank(f.split(',')[0]))}>{f}</button>
          ))}
        </div>
      </Fold>

      <Fold title="Como guardar a comida">
        <Tips list={FOOD_TIPS} />
        <p className="st-hint">Fontes: <Src id="rgfood" go={go} /> · calorias por idade <Src id="usda" go={go} /> <Src id="sphere" go={go} /></p>
      </Fold>
    </>
  );
}

// ---------- Itens ----------

function ItemsTab({ st, go }: { st: St; go: (v: View) => void }) {
  const { recs, house } = st;
  const all = itemRows(recs, house);
  const rows = all.filter((r) => r.target > 0);
  const extra = all.filter((r) => r.target === 0);
  const missing = rows.filter((r) => r.have < r.target);
  const done = rows.filter((r) => r.have >= r.target);
  const hidden = hiddenItems(recs);
  const [edit, setEdit] = useState<ItemRow | null>(null);
  const [newName, setNewName] = useState('');

  const save = (r: ItemRow, patch: Partial<ItemRec>) => {
    const base: ItemRec = r.rec ?? { id: 'item-' + r.key, kind: 'item', key: r.key, have: 0, updatedAt: 0, by: st.by };
    st.put({ ...base, ...patch });
  };

  const row = (r: ItemRow) => (
    <div className={'st-row' + (r.target > 0 && r.have >= r.target ? ' done' : '')} key={r.key}>
      <button className="st-row-text" data-nav onClick={() => setEdit(r)}>
        <b>{r.name}</b>
        <small>
          precisa {fmt(r.target)}
          {r.rec?.expiry ? <> · <Exp expiry={r.rec.expiry} /></> : null}
        </small>
      </button>
      <NumInput value={r.have} onChange={(v) => save(r, { have: Math.round(v) })} />
    </div>
  );

  return (
    <>
      <div className="st-goal">
        <div className="st-card-head"><span>{missing.length ? `Faltam ${missing.length}` : 'Tudo completo'}</span><b>{done.length} / {rows.length}</b></div>
        <Bar have={done.length} goal={rows.length} />
      </div>

      {edit && (
        <div className="st-form">
          <div className="st-form-title">{edit.name}</div>
          <Field label="Precisa"><NumInput value={edit.target} onChange={(v) => { save(edit, { target: Math.round(v) }); setEdit({ ...edit, target: Math.round(v) }); }} /></Field>
          <Field label="Validade"><input type="date" value={edit.rec?.expiry ?? ''} onChange={(e) => save(edit, { expiry: e.target.value || undefined })} /></Field>
          {edit.def?.tip && <p className="st-hint">{edit.def.tip}</p>}
          {edit.def && <p className="st-hint">Fonte <Src id={edit.def.src} go={go} /></p>}
          <div className="st-actions">
            {!edit.custom && edit.rec?.target !== undefined && (
              <button className="st-cta ghost" data-nav onClick={() => { save(edit, { target: undefined }); setEdit(null); }}>Meta padrão</button>
            )}
            {!edit.custom && (
              <button className="st-cta danger" data-nav onClick={() => { save(edit, { hidden: true }); setEdit(null); }}>Tirar da lista</button>
            )}
            {edit.custom && edit.rec && (
              <button className="st-cta danger" data-nav onClick={() => { st.remove(edit.rec!.id); setEdit(null); }}>Apagar item</button>
            )}
            <button className="st-cta" data-nav onClick={() => setEdit(null)}>Pronto</button>
          </div>
        </div>
      )}

      {missing.length > 0 && (
        <Section title="Falta">
          <div className="st-list">{missing.map(row)}</div>
        </Section>
      )}

      {done.length > 0 && (
        <Fold title={`Completos (${done.length})`} open={missing.length === 0}>
          <div className="st-list">{done.map(row)}</div>
        </Fold>
      )}

      {extra.length > 0 && (
        <Fold title={`Opcionais (${extra.length})`}>
          <div className="st-list">{extra.map(row)}</div>
          <p className="st-hint">Sem meta para a sua casa. Toque no nome para pôr uma.</p>
        </Fold>
      )}

      {hidden.length > 0 && (
        <Fold title={`Tirados da lista (${hidden.length})`}>
          <div className="st-list">
            {hidden.map((d) => (
              <div className="st-row" key={d.key}>
                <div className="st-row-text"><b>{d.name}</b></div>
                <button className="text-btn" data-nav onClick={() => { const rec = live<ItemRec>(recs, 'item').find((r) => r.key === d.key); if (rec) st.put({ ...rec, hidden: false }); }}>
                  Voltar
                </button>
              </div>
            ))}
          </div>
        </Fold>
      )}

      <Fold title="Adicionar item">
        <div className="st-add">
          <input value={newName} placeholder="Ex.: vela" onChange={(e) => setNewName(e.target.value)} />
          <button
            className="st-cta"
            data-nav
            disabled={!newName.trim()}
            onClick={() => {
              const key = 'meu-' + newId();
              st.put({ id: 'item-' + key, kind: 'item', key, name: newName.trim(), section: 'Meus itens', have: 0, target: 1, updatedAt: 0, by: st.by });
              setNewName('');
            }}
          >
            Adicionar
          </button>
        </div>
      </Fold>
      <p className="st-hint">Toque no nome para mudar a meta, pôr validade ou tirar da lista.</p>
    </>
  );
}

// ---------- Remédios ----------

function MedsTab({ st }: { st: St }) {
  const meds = live<Med>(st.recs, 'remedio').sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const [edit, setEdit] = useState<Med | null>(null);
  const blank = (): Med => ({ id: newId(), kind: 'remedio', updatedAt: 0, by: st.by, name: '', who: '', unit: 'comprimidos', perDay: 1, have: 0, reserveDays: st.house.days });

  return (
    <>
      {edit ? (
        <LotForm
          title="Remédio"
          lot={edit}
          fields={(m, set) => (
            <>
              <Field label="Nome"><input value={m.name} placeholder="Como está na caixa" onChange={(e) => set({ ...m, name: e.target.value })} /></Field>
              <Field label="Para quem"><input value={m.who} placeholder="Opcional" onChange={(e) => set({ ...m, who: e.target.value })} /></Field>
              <Field label="Unidade"><input value={m.unit} placeholder="comprimidos, ml, doses" onChange={(e) => set({ ...m, unit: e.target.value })} /></Field>
              <Field label="Usa por dia"><NumInput value={m.perDay} step={0.5} onChange={(v) => set({ ...m, perDay: v })} /></Field>
              <Field label="Tem em casa"><NumInput value={m.have} onChange={(v) => set({ ...m, have: v })} /></Field>
              <Field label="Dias de reserva"><NumInput value={m.reserveDays} min={1} onChange={(v) => set({ ...m, reserveDays: Math.max(1, Math.round(v)) })} /></Field>
              <Field label="Validade"><input type="date" value={m.expiry ?? ''} onChange={(e) => set({ ...m, expiry: e.target.value || undefined })} /></Field>
              <p className="st-hint">Use o que está na receita ou o que o médico orientou.</p>
            </>
          )}
          onSave={(m) => { st.put({ ...m, name: m.name.trim() || 'Remédio' }); setEdit(null); }}
          onCancel={() => setEdit(null)}
          onDelete={st.recs[edit.id] ? () => { st.remove(edit.id); setEdit(null); } : undefined}
        />
      ) : (
        <div className="st-actions one">
          <button className="st-cta" data-nav onClick={() => setEdit(blank())}>+ Registrar remédio</button>
        </div>
      )}

      <Section title="Remédios da família">
        {meds.length ? (
          <div className="st-list">
            {meds.map((m) => {
              const need = m.perDay * m.reserveDays;
              const days = m.perDay > 0 ? m.have / m.perDay : Infinity;
              return (
                <button className="st-row" data-nav key={m.id} onClick={() => setEdit(m)}>
                  <div className="st-row-text">
                    <b>{m.name}{m.who ? ` · ${m.who}` : ''}</b>
                    <small>
                      {fmt(m.have, 1)} {m.unit}
                      {m.perDay > 0 ? ` · dá ${fmt(Math.floor(days))} dias de ${m.reserveDays}` : ''}
                      {m.perDay > 0 && m.have < need ? ` · faltam ${fmt(need - m.have, 1)}` : ''}
                    </small>
                    <Bar have={m.have} goal={need} />
                  </div>
                  <Exp expiry={m.expiry} />
                </button>
              );
            })}
          </div>
        ) : (
          <p className="st-hint">Nenhum cadastrado. Se ninguém usa remédio contínuo, pode deixar vazio.</p>
        )}
      </Section>
      <p className="st-hint">{MED_NOTE}</p>
    </>
  );
}

// ---------- Fontes ----------

function SourcesTab() {
  return (
    <>
      <p className="st-hint">Cada número do Estoque mostra a fonte entre colchetes. Endereços para abrir quando tiver internet:</p>
      <ol className="st-sources">
        {SOURCES.map((s) => (
          <li key={s.id}>
            <b>{s.name}</b>
            <span>{s.what}</span>
            {s.url && <small>{s.url}</small>}
          </li>
        ))}
      </ol>
      <p className="st-hint">Lidas em 29/12/2026. É uma base de planejamento, não uma regra. Siga sempre os avisos da Defesa Civil da sua cidade.</p>
    </>
  );
}

// ---------- formulários ----------

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="st-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function LotForm<T extends { id: string }>(p: {
  title: string;
  lot: T;
  fields: (l: T, set: (l: T) => void) => ReactNode;
  onSave: (l: T) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [l, setL] = useState(p.lot);
  useEffect(() => setL(p.lot), [p.lot]);
  return (
    <div className="st-form">
      <div className="st-form-title">{p.title}</div>
      {p.fields(l, setL)}
      <div className="st-actions">
        {p.onDelete && <button className="st-cta danger" data-nav onClick={p.onDelete}>Apagar</button>}
        <button className="st-cta ghost" data-nav onClick={p.onCancel}>Cancelar</button>
        <button className="st-cta" data-nav onClick={() => p.onSave(l)}>Salvar</button>
      </div>
    </div>
  );
}
