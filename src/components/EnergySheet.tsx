import { useEffect, useState } from 'react';
import { Launcher, type EnergySnap } from '../native/launcher';
import { Sheet, SheetItem } from './Sheet';

/** Bateria e calor: mede por 15 s quem está usando a CPU, direto no celular. */
const SECS = 15;

function label(name: string) {
  if (name.includes('syncthing')) return 'Arquivos (Syncthing)';
  if (name.includes('tor') || name.includes('lyrebird')) return 'Chat Seguro (Tor)';
  return 'Estoa (app e Chat Seguro)';
}

export function EnergySheet({ onClose }: { onClose: () => void }) {
  const [a, setA] = useState<EnergySnap | null>(null);
  const [b, setB] = useState<EnergySnap | null>(null);
  const [left, setLeft] = useState(SECS);
  const [tela60, setTela60] = useState(false);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!Launcher.energy) return;
    let stop = false;
    setB(null);
    setLeft(SECS);
    Launcher.energy().then((s) => {
      if (stop) return;
      setA(s);
      setTela60(s.tela60);
      let n = SECS;
      const t = window.setInterval(() => {
        n -= 1;
        setLeft(n);
        if (n <= 0) {
          window.clearInterval(t);
          Launcher.energy?.().then((s2) => { if (!stop) setB(s2); });
        }
      }, 1000);
    });
    return () => { stop = true; };
  }, [run]);

  if (!Launcher.energy) {
    return (
      <Sheet title="Bateria e calor" onClose={onClose}>
        <div className="sheet-foot">Só no celular.</div>
      </Sheet>
    );
  }

  const rows: { name: string; pct: number }[] = [];
  if (a && b) {
    const secs = Math.max(1, (b.at - a.at) / 1000);
    const by = new Map<string, number>();
    for (const p of b.procs) {
      const before = a.procs.find((x) => x.pid === p.pid)?.ms ?? 0;
      const k = label(p.name);
      by.set(k, (by.get(k) ?? 0) + Math.max(0, p.ms - before));
    }
    for (const [name, ms] of by) rows.push({ name, pct: Math.round((ms / 10) / secs) });
    rows.sort((x, y) => y.pct - x.pct);
  }
  const snap = b ?? a;

  return (
    <Sheet title="Bateria e calor" onClose={onClose}>
      <div className="sheet-foot" style={{ textAlign: 'left' }}>
        {snap?.tempC != null && <>Bateria a {snap.tempC.toFixed(1)} °C{snap.level != null ? ` · ${snap.level}%` : ''}{snap.charging ? ' · na tomada' : ''}<br /></>}
        {snap?.hz != null && <>Tela agora: {snap.hz} Hz<br /></>}
        {!b ? <>Medindo a CPU… {left} s</> : (
          <>
            CPU nos últimos {SECS} s (100% = um núcleo inteiro):
            {rows.map((r) => <div key={r.name}>· {r.name}: {r.pct}%</div>)}
            <span className="muted">A tela do Estoa (WebView) roda à parte e não entra nesta conta.</span>
          </>
        )}
      </div>
      {b && <SheetItem onClick={() => setRun((n) => n + 1)}>Medir de novo</SheetItem>}
      <SheetItem
        onClick={() => {
          const v = !tela60;
          setTela60(v);
          Launcher.setTela60?.({ value: v });
        }}
      >
        Tela a 60 Hz no Estoa: {tela60 ? 'ligada' : 'desligada'}
      </SheetItem>
      <div className="sheet-foot">Com 60 Hz o Estoa desenha metade dos quadros e esquenta menos. Os outros apps continuam como estão.</div>
    </Sheet>
  );
}
