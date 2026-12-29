import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  FOOD_IDEAS, FOOD_TIPS, GROUPS, MED_NOTE, PERIODS, SECTIONS, SOURCES, WATER, WATER_TIPS, sourceIndex,
} from './data';
import {
  addMonths, brDate, expState, fmt, hiddenItems, itemRows, kcalPerDay, live, newId, people, shoppingList, summary,
  waterPerDay, type FoodLot, type House, type ItemRec, type ItemRow, type Med, type WaterLot,
} from './model';
import { useStock } from './useStock';
import { StockShare } from './StockShare';
import './stock.css';

type Tab = 'resumo' | 'casa' | 'agua' | 'comida' | 'itens' | 'remedios' | 'partilhar' | 'fontes';
const TABS: { id: Tab; label: string }[] = [
  { id: 'resumo', label: 'Resumo' },
  { id: 'casa', label: 'Casa' },
  { id: 'agua', label: 'Água' },
  { id: 'comida', label: 'Comida' },
  { id: 'itens', label: 'Itens' },
  { id: 'remedios', label: 'Remédios' },
  { id: 'partilhar', label: 'Compartilhar' },
  { id: 'fontes', label: 'Fontes' },
];

/** Número da fonte, como [3]; toca e abre a aba Fontes. */
function Src({ id, go }: { id: string; go: (t: Tab) => void }) {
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
  const { recs, house } = st;
  const [tab, setTab] = useState<Tab>('resumo');

  useEffect(() => {
    const onBack = (e: Event) => {
      if (tab !== 'resumo') {
        e.preventDefault();
        setTab('resumo');
      }
    };
    window.addEventListener('estoaback', onBack);
    return () => window.removeEventListener('estoaback', onBack);
  }, [tab]);

  const setHouse = (h: Partial<House>) => st.put({ ...house, ...h });

  return (
    <div className="panel st">
      <div className="panel-head">
        <div className="panel-title">Estoque</div>
        <button className="text-btn" data-nav onClick={onClose}>
          Fechar
        </button>
      </div>
      <div className="st-tabs">
        {TABS.map((t) => (
          <button key={t.id} data-nav className={'st-tab' + (tab === t.id ? ' on' : '')} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="st-body">
        {tab === 'resumo' && <Summary st={st} go={setTab} />}
        {tab === 'casa' && <HouseTab house={house} set={setHouse} go={setTab} />}
        {tab === 'agua' && <WaterTab st={st} go={setTab} />}
        {tab === 'comida' && <FoodTab st={st} go={setTab} />}
        {tab === 'itens' && <ItemsTab st={st} go={setTab} />}
        {tab === 'remedios' && <MedsTab st={st} />}
        {tab === 'partilhar' && <StockShare lastPeer={st.lastPeer} fileError={st.fileError} onSynced={st.pull} />}
        {tab === 'fontes' && <SourcesTab />}
        {!recs && null}
      </div>
    </div>
  );
}

type St = ReturnType<typeof useStock>;

// ---------- Resumo ----------

function Summary({ st, go }: { st: St; go: (t: Tab) => void }) {
  const { recs, house } = st;
  const s = useMemo(() => summary(recs, house), [recs, house]);
  const [copied, setCopied] = useState(false);
  const n = people(house);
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
      <button className="st-house" data-nav onClick={() => go('casa')}>
        <div>
          <b>{n} {n === 1 ? 'pessoa' : 'pessoas'}</b>
          {house.pets ? ` · ${house.pets} ${house.pets === 1 ? 'pet' : 'pets'}` : ''}
          <span> · meta de {house.days} dias</span>
        </div>
        <small>Tocar para mudar a casa e o período</small>
      </button>

      <div className="st-cards">
        <button className="st-card" data-nav onClick={() => go('agua')}>
          <div className="st-card-head"><span>Água</span><b>{fmt(s.water.have)} / {fmt(s.water.goal)} L</b></div>
          <Bar have={s.water.have} goal={s.water.goal} />
          <small>{s.water.missing > 0 ? `Faltam ${fmt(Math.ceil(s.water.missing))} litros` : 'Completo'}</small>
        </button>
        <button className="st-card" data-nav onClick={() => go('comida')}>
          <div className="st-card-head"><span>Comida</span><b>{fmt(s.food.days, 1)} / {house.days} dias</b></div>
          <Bar have={s.food.have} goal={s.food.goal} />
          <small>{s.food.missing > 0 ? `Faltam ${fmt(Math.ceil(s.food.missing / 100) * 100)} kcal` : s.food.goal ? 'Completo' : 'Cadastre a casa'}</small>
        </button>
        <button className="st-card" data-nav onClick={() => go('itens')}>
          <div className="st-card-head"><span>Itens do kit</span><b>{s.items.done} / {s.items.total}</b></div>
          <Bar have={s.items.done} goal={s.items.total} />
          <small>{s.items.missing.length ? `Faltam ${s.items.missing.length} itens` : 'Completo'}</small>
        </button>
        <button className="st-card" data-nav onClick={() => go('remedios')}>
          <div className="st-card-head"><span>Remédios</span><b>{s.meds.total - s.meds.short.length} / {s.meds.total}</b></div>
          <Bar have={s.meds.total - s.meds.short.length} goal={s.meds.total} />
          <small>{s.meds.total ? (s.meds.short.length ? `${s.meds.short.length} abaixo da reserva` : 'Reserva completa') : 'Nenhum cadastrado'}</small>
        </button>
      </div>

      {s.alerts.length > 0 && (
        <Section title="Validade">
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

      <Section title="O que falta">
        <pre className="st-pre">{shoppingList(recs, house)}</pre>
        <button className="st-cta ghost" data-nav onClick={copy}>{copied ? 'Copiado' : 'Copiar lista'}</button>
      </Section>
      <p className="st-hint">
        Mínimo recomendado: 72 horas <Src id="dcn" go={go} />. Os números são uma base para planejar; cada família ajusta ao seu caso.
      </p>
    </>
  );
}

// ---------- Casa ----------

function HouseTab({ house, set, go }: { house: House; set: (h: Partial<House>) => void; go: (t: Tab) => void }) {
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

function WaterTab({ st, go }: { st: St; go: (t: Tab) => void }) {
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
        <small>{s.water.missing > 0 ? `Faltam ${fmt(Math.ceil(s.water.missing))} litros, cerca de ${fmt(Math.ceil(s.water.missing / 2))} garrafas PET de 2 L` : 'Completo'}</small>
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
          <p className="st-hint">Nada ainda. Toque em um botão acima para registrar.</p>
        )}
      </Section>

      <Section title="Como guardar">
        <Tips list={WATER_TIPS} />
        <p className="st-hint">Fontes: <Src id="rgwater" go={go} /> <Src id="ms" go={go} /></p>
      </Section>
    </>
  );
}

// ---------- Comida ----------

function FoodTab({ st, go }: { st: St; go: (t: Tab) => void }) {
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

      <Section title="Ideias baratas que duram">
        <div className="st-chips wrap">
          {FOOD_IDEAS.map((f) => (
            <button key={f} data-nav className="st-chip" onClick={() => setAdding(blank(f.split(',')[0]))}>{f}</button>
          ))}
        </div>
      </Section>

      <Section title="Como guardar">
        <Tips list={FOOD_TIPS} />
        <p className="st-hint">Fontes: <Src id="rgfood" go={go} /> · calorias por idade <Src id="usda" go={go} /> <Src id="sphere" go={go} /></p>
      </Section>
    </>
  );
}

// ---------- Itens ----------

function ItemsTab({ st, go }: { st: St; go: (t: Tab) => void }) {
  const { recs, house } = st;
  const rows = itemRows(recs, house);
  const hidden = hiddenItems(recs);
  const [edit, setEdit] = useState<ItemRow | null>(null);
  const [newName, setNewName] = useState('');
  const sections = [...SECTIONS, 'Meus itens'];

  const save = (r: ItemRow, patch: Partial<ItemRec>) => {
    const base: ItemRec = r.rec ?? { id: 'item-' + r.key, kind: 'item', key: r.key, have: 0, updatedAt: 0, by: st.by };
    st.put({ ...base, ...patch });
  };

  return (
    <>
      {edit && (
        <div className="st-form">
          <div className="st-form-title">{edit.name}</div>
          <Field label="Meta"><NumInput value={edit.target} onChange={(v) => { save(edit, { target: Math.round(v) }); setEdit({ ...edit, target: Math.round(v) }); }} /></Field>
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

      {sections.map((sec) => {
        const list = rows.filter((r) => r.section === sec);
        if (!list.length) return null;
        return (
          <Section key={sec} title={sec}>
            <div className="st-list">
              {list.map((r) => (
                <div className={'st-row' + (r.target > 0 && r.have >= r.target ? ' done' : '')} key={r.key}>
                  <button className="st-row-text" data-nav onClick={() => setEdit(r)}>
                    <b>{r.name}</b>
                    <small>
                      meta {fmt(r.target)}{r.def ? ` ${r.def.unit}` : ''}
                      {r.rec?.expiry ? <> · <Exp expiry={r.rec.expiry} /></> : null}
                    </small>
                  </button>
                  <NumInput value={r.have} onChange={(v) => save(r, { have: Math.round(v) })} />
                </div>
              ))}
            </div>
          </Section>
        );
      })}

      {hidden.length > 0 && (
        <Section title="Tirados da lista">
          <div className="st-list">
            {hidden.map((d) => (
              <div className="st-row" key={d.key}>
                <div className="st-row-text"><b>{d.name}</b><small>Não conta no que falta</small></div>
                <button className="text-btn" data-nav onClick={() => { const rec = live<ItemRec>(recs, 'item').find((r) => r.key === d.key); if (rec) st.put({ ...rec, hidden: false }); }}>
                  Voltar
                </button>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Adicionar item">
        <div className="st-add">
          <input value={newName} placeholder="Ex.: vela, papel higiênico" onChange={(e) => setNewName(e.target.value)} />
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
        <p className="st-hint">Toque no nome de um item para mudar a meta, pôr validade (pilhas, por exemplo) ou tirar da lista o que você não quer.</p>
      </Section>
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
      <div className="st-note">{MED_NOTE}</div>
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
          <p className="st-hint">Nenhum remédio cadastrado. Se ninguém usa remédio contínuo, pode deixar vazio.</p>
        )}
      </Section>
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
