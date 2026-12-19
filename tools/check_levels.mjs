// Confere se o fim de cada fase é alcançável com a física do jogo.
// Simula pulos (com e sem corrida, segurando o botão por tempos diferentes) a partir
// de cada ponto onde dá para ficar de pé e faz uma busca até o portal/saída.
// Uso: node tools/check_levels.mjs
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../app/src/main/assets/games/', import.meta.url).pathname;

function loadLevels(file, name) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(root + file, 'utf8'), ctx);
  return ctx.window[name];
}

/**
 * cfg: T, G, jump, jumpRun, cut, walk, run, accel, airAccel, term, bw, bh,
 *      solid(ch), oneway(ch), deadly(ch), spring(ch), double (pulo duplo)
 */
function check(level, cfg, goalChars) {
  const rows = level.rows, Hh = rows.length, Wd = rows[0].length, T = cfg.T;
  const grid = rows.map(r => r.split(''));
  // plataformas móveis viram plataformas finas em todo o trajeto
  for (let y = 0; y < Hh; y++) for (let x = 0; x < Wd; x++) {
    if (cfg.movers && grid[y][x] === 'm') for (let k = -3; k <= 5; k++) if (x + k >= 0 && x + k < Wd && rows[y][x + k] === ' ') grid[y][x + k] = '~';
  }
  const at = (x, y) => (x < 0 || x >= Wd) ? '#' : (y < 0 ? ' ' : (y >= Hh ? ' ' : grid[y][x]));
  const solid = c => cfg.solid(c);
  const plat = c => cfg.oneway(c) || c === '~' || (cfg.movers && (c === 'v' || c === 'm'));
  let start = null; const goals = [];
  for (let y = 0; y < Hh; y++) for (let x = 0; x < Wd; x++) {
    if (rows[y][x] === 'P') start = { x, y };
    if (goalChars.includes(rows[y][x])) goals.push({ x, y });
  }
  const dt = 1 / 60;
  function sim(x0, yb, vx0, dir, hold, doubleAt) {
    let x = x0 - cfg.bw / 2, y = yb - cfg.bh, vx = vx0, vy = hold >= 0 ? -(Math.abs(vx0) > cfg.walk + 5 ? cfg.jumpRun : cfg.jump) : 0;
    let t = 0, usedDouble = false;
    for (let i = 0; i < 240; i++) {
      t += dt;
      const max = Math.abs(vx0) > cfg.walk + 5 ? cfg.run : cfg.walk;
      vx += dir * cfg.airAccel * dt; if (Math.abs(vx) > max) vx = dir * max;
      if (doubleAt >= 0 && !usedDouble && t >= doubleAt) { vy = -cfg.double; usedDouble = true; }
      vy = Math.min(vy + cfg.G * dt, cfg.term);
      if (hold >= 0 && t > hold && vy < -cfg.cut && !(usedDouble)) vy = -cfg.cut;
      // x
      x += vx * dt;
      const top = Math.floor(y / T), bot = Math.floor((y + cfg.bh - 0.01) / T);
      if (vx > 0) { const cx = Math.floor((x + cfg.bw - 0.01) / T); for (let ty = top; ty <= bot; ty++) if (solid(at(cx, ty))) { x = cx * T - cfg.bw; vx = 0; break; } }
      else if (vx < 0) { const cx = Math.floor(x / T); for (let ty = top; ty <= bot; ty++) if (solid(at(cx, ty))) { x = (cx + 1) * T; vx = 0; break; } }
      // y
      const prevBottom = y + cfg.bh;
      y += vy * dt;
      const l = Math.floor(x / T), r = Math.floor((x + cfg.bw - 0.01) / T);
      if (vy > 0) {
        const cy = Math.floor((y + cfg.bh - 0.01) / T);
        for (let tx = l; tx <= r; tx++) {
          const c = at(tx, cy);
          if (cfg.spring && cfg.spring(c) && prevBottom <= cy * T + 8 + 1 && y + cfg.bh >= cy * T + 8) { y = cy * T + 8 - cfg.bh; vy = -cfg.springV; break; }
          if (solid(c) || (plat(c) && prevBottom <= cy * T + 1)) {
            y = cy * T - cfg.bh;
            const cx = Math.floor((x + cfg.bw / 2) / T);
            if (cfg.deadly(at(cx, cy - 1)) || cfg.deadly(c)) return null;
            return { x: x + cfg.bw / 2, yb: y + cfg.bh, col: cx, row: cy - 1 };
          }
          if (cfg.deadly(c) && c !== '^') return null;
        }
      } else if (vy < 0) {
        const cy = Math.floor(y / T);
        for (let tx = l; tx <= r; tx++) if (solid(at(tx, cy))) { y = (cy + 1) * T; vy = 0; break; }
      }
      if (y > Hh * T) return null;
    }
    return null;
  }
  const seen = new Set(), queue = [];
  const key = (c, r) => c + ',' + r;
  const push = (c, r) => { const k = key(c, r); if (!seen.has(k)) { seen.add(k); queue.push([c, r]); } };
  push(start.x, start.y);
  let reached = false;
  while (queue.length) {
    const [c, r] = queue.shift();
    if (goals.some(g => Math.abs(g.x - c) <= 1 && Math.abs(g.y - r) <= 2)) { reached = true; break; }
    const yb = (r + 1) * T;
    // andar
    for (const d of [-1, 1]) {
      const nc = c + d;
      if (solid(at(nc, r))) continue;
      const below = at(nc, r + 1);
      if (solid(below) || plat(below)) { if (!cfg.deadly(at(nc, r))) push(nc, r); }
    }
    const x0 = c * T + T / 2;
    for (const dir of [-1, 0, 1]) {
      for (const sp of [0, cfg.walk, cfg.run]) {
        if (dir === 0 && sp) continue;
        for (const hold of [-1, 0, 0.08, 0.16, 0.25, 9]) {
          const dbl = cfg.double ? [-1, 0.25, 0.4, 0.55] : [-1];
          for (const da of dbl) {
            if (hold < 0 && da >= 0 && !cfg.double) continue;
            const res = sim(x0, yb, dir * sp, dir, hold, da);
            if (res && res.row >= 0) push(res.col, res.row);
          }
        }
      }
    }
  }
  let far = 0; for (const k of seen) far = Math.max(far, +k.split(",")[0]);
  return { reached, explored: seen.size, far };
}

const salto = loadLevels('salto/levels.js', 'SALTO_LEVELS');
const saltoCfg = {
  T: 16, G: 600, jump: 250, jumpRun: 262, cut: 96, walk: 100, run: 152, airAccel: 480, term: 330, bw: 11, bh: 14,
  solid: c => '#=*!u'.includes(c), oneway: c => c === '-', deadly: c => c === '^' || c === 'L',
  spring: c => c === 'j', springV: 470, movers: true
};
let ok = true;
salto.forEach((l, i) => {
  const r = check(l, saltoCfg, ['F']);
  console.log(`Salto ${i + 1} ${l.name}: ${r.reached ? 'ok' : 'NÃO ALCANÇA O PORTAL'} (${r.explored} pontos, até coluna ${r.far})`);
  if (!r.reached) ok = false;
});

try {
  const vig = loadLevels('vigilia/levels.js', 'VIGILIA_LEVELS');
  for (const [i, l] of vig.entries()) {
    const base = {
      T: 16, G: 900, jump: 320, jumpRun: 320, cut: 120, walk: 85, run: 85, airAccel: 900, term: 400, bw: 10, bh: 24,
      solid: c => c === '#', oneway: c => c === '-', deadly: c => c === '^', spring: null
    };
    const need = l.needs || [];
    const r = check(l, Object.assign({}, base, need.includes('duplo') ? { double: 260 } : {}), ['E', 'B']);
    console.log(`Vigília ${i + 1} ${l.name}: ${r.reached ? 'ok' : 'NÃO ALCANÇA A SAÍDA'} (${r.explored} pontos, até coluna ${r.far})`);
    if (!r.reached) ok = false;
    // segredos que pedem pulo duplo
    if (l.secret) {
      const r2 = check(l, Object.assign({}, base, { double: 260 }), ['H']);
      const r1 = check(l, base, ['H']);
      console.log(`   fragmento de vida: ${r2.reached ? 'alcançável' : 'INALCANÇÁVEL'} com pulo duplo, ${r1.reached ? 'também sem' : 'só com'} ele`);
    }
  }
} catch (e) { if (e.code !== 'ENOENT') throw e; }
process.exit(ok ? 0 : 1);
