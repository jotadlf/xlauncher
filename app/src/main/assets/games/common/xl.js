/*
 * XL: ponte entre os jogos (Phaser) e o XLauncher.
 * Entrada (controle físico, teclado, toque), saves, som sintetizado,
 * pixel art gerada em código, menus e utilidades comuns.
 * No navegador do PC tudo funciona sem o launcher (saves no localStorage).
 */
(function () {
  'use strict';
  const nat = window.XLNative || null;
  const XL = window.XL = { native: !!nat };

  // ------------------------------------------------------------------ launcher
  function safe(f, d) { try { return f(); } catch (e) { return d; } }
  XL.load = function (game) {
    const s = safe(() => nat ? nat.load(game) : localStorage.getItem('xl_' + game), '');
    return safe(() => (s ? JSON.parse(s) : {}), {}) || {};
  };
  XL.store = function (game, obj) {
    const s = JSON.stringify(obj);
    safe(() => nat ? nat.save(game, s) : localStorage.setItem('xl_' + game, s));
  };
  XL.exit = function () { if (nat) safe(() => nat.exit()); else location.reload(); };
  XL.buzz = function (ms) { safe(() => nat ? nat.buzz(ms | 0) : (navigator.vibrate && navigator.vibrate(ms))); };
  XL.playing = function (on) { if (nat) safe(() => nat.playing(!!on)); };
  XL.ready = function () { if (nat) safe(() => nat.ready()); };
  XL.soundOn = nat ? safe(() => nat.soundOn(), true) : true;
  XL.padMode = nat ? safe(() => nat.padMode(), 0) : 0;   // 0 auto, 1 sempre, 2 nunca

  // ------------------------------------------------------------------ entrada
  // Botões lógicos: left right up down a b x y l r start back
  const src = { k: {}, p: {}, t: {}, g: {} };
  let queue = [];
  const In = XL.input = { pressed: {} };
  function anyDown(n) { return !!(src.k[n] || src.p[n] || src.t[n] || src.g[n]); }
  function set(s, n, down) {
    const before = anyDown(n);
    src[s][n] = !!down;
    if (down && !before) queue.push(n);
  }
  In.down = anyDown;
  In.hit = function (n) { return !!In.pressed[n]; };
  /** Chamado uma vez por quadro, antes da lógica do jogo. */
  In.poll = function () {
    pollGamepads();
    In.pressed = {};
    for (const n of queue) In.pressed[n] = true;
    queue = [];
  };
  In.clear = function () {
    for (const s in src) src[s] = {};
    queue = []; In.pressed = {};
  };
  /** Direção horizontal: -1, 0 ou 1. */
  In.dx = function () { return (anyDown('right') ? 1 : 0) - (anyDown('left') ? 1 : 0); };
  In.dy = function () { return (anyDown('down') ? 1 : 0) - (anyDown('up') ? 1 : 0); };
  In.ok = function () { return In.hit('a'); };
  In.cancel = function () { return In.hit('b') || In.hit('back'); };

  // vindo do Android (Activity repassa teclas e analógico)
  window.xlKey = function (n, down, pad) {
    set('p', n, !!down);
    if (pad) XL.touchAuto(false);
  };
  window.xlPause = function () { In.clear(); if (XL.onAppPause) XL.onAppPause(); };

  // teclado (PC)
  const keymap = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down',
    KeyZ: 'a', Space: 'a', KeyX: 'x', KeyC: 'y', KeyV: 'b', ShiftLeft: 'b',
    KeyQ: 'l', KeyE: 'r', Enter: 'start', KeyP: 'start', Escape: 'back', Backspace: 'back'
  };
  addEventListener('keydown', function (e) {
    const n = keymap[e.code]; if (!n) return;
    e.preventDefault(); if (!e.repeat) set('k', n, true);
    XL.touchAuto(false);
  });
  addEventListener('keyup', function (e) { const n = keymap[e.code]; if (n) { e.preventDefault(); set('k', n, false); } });
  addEventListener('blur', function () { src.k = {}; src.t = {}; });

  // Gamepad API (navegador do PC; no app as teclas chegam pelo xlKey)
  const gpMap = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'l', 5: 'r', 6: 'l', 7: 'r', 8: 'back', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
  function pollGamepads() {
    if (nat || !navigator.getGamepads) return;
    const pads = safe(() => navigator.getGamepads(), []) || [];
    const now = {};
    for (const gp of pads) {
      if (!gp) continue;
      gp.buttons.forEach((b, i) => { const n = gpMap[i]; if (n && b.pressed) now[n] = true; });
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (ax < -0.45) now.left = true; if (ax > 0.45) now.right = true;
      if (ay < -0.55) now.up = true; if (ay > 0.55) now.down = true;
    }
    const names = ['left', 'right', 'up', 'down', 'a', 'b', 'x', 'y', 'l', 'r', 'start', 'back'];
    let used = false;
    for (const n of names) { if (!!now[n] !== !!src.g[n]) { set('g', n, !!now[n]); used = true; } }
    if (used) XL.touchAuto(false);
  }

  // ------------------------------------------------------------------ controle na tela
  let touchEl = null, touchWanted = false;
  /**
   * Monta os botões na tela. cfg.buttons: lista de [nome, rótulo], de baixo para cima,
   * da direita para a esquerda (o primeiro fica no canto).
   */
  XL.touch = function (cfg) {
    if (touchEl) touchEl.remove();
    const el = document.createElement('div');
    el.id = 'xltouch';
    el.innerHTML = '<div class="dpad"><i class="u"></i><i class="d"></i><i class="l"></i><i class="r"></i></div>' +
      '<div class="pause" data-b="start">II</div>' +
      cfg.buttons.map((b, i) => '<div class="btn b' + i + '" data-b="' + b[0] + '">' + b[1] + '</div>').join('');
    document.body.appendChild(el);
    touchEl = el;
    const dpad = el.querySelector('.dpad');
    const ptrs = new Map();   // pointerId -> lista de botões
    function namesAt(x, y) {
      const r = dpad.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = x - cx, dy = y - cy;
      const out = [];
      if (Math.hypot(dx, dy) < r.width * 0.85) {
        const dead = r.width * 0.12;
        if (dx < -dead && Math.abs(dy) < Math.abs(dx) * 2.2) out.push('left');
        if (dx > dead && Math.abs(dy) < Math.abs(dx) * 2.2) out.push('right');
        if (dy < -dead * 1.4 && Math.abs(dx) < Math.abs(dy) * 1.6) out.push('up');
        if (dy > dead * 1.4 && Math.abs(dx) < Math.abs(dy) * 1.6) out.push('down');
        return out;
      }
      const t = document.elementFromPoint(x, y);
      const b = t && t.closest && t.closest('[data-b]');
      if (b && el.contains(b)) out.push(b.dataset.b);
      return out;
    }
    function refresh() {
      const all = {};
      ptrs.forEach(l => l.forEach(n => { all[n] = true; }));
      const names = ['left', 'right', 'up', 'down', 'a', 'b', 'x', 'y', 'l', 'r', 'start'];
      for (const n of names) if (!!all[n] !== !!src.t[n]) set('t', n, !!all[n]);
      el.querySelectorAll('[data-b]').forEach(b => b.classList.toggle('on', !!all[b.dataset.b]));
      dpad.className = 'dpad' + ['left', 'right', 'up', 'down'].filter(n => all[n]).map(n => ' ' + n[0]).join('');
    }
    function down(e) {
      ptrs.set(e.pointerId, namesAt(e.clientX, e.clientY));
      refresh(); e.preventDefault();
    }
    function move(e) {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, namesAt(e.clientX, e.clientY));
      refresh(); e.preventDefault();
    }
    function up(e) { ptrs.delete(e.pointerId); refresh(); }
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
    const hasPad = nat ? safe(() => nat.hasPad(), false) : false;
    touchWanted = XL.padMode === 1 || (XL.padMode === 0 && !hasPad && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
    apply();
  };
  function apply() { if (touchEl) touchEl.style.display = touchWanted ? '' : 'none'; }
  /** No modo automático: some com controle físico, volta com toque. */
  XL.touchAuto = function (show) {
    if (XL.padMode !== 0) return;
    if (touchWanted !== show) { touchWanted = show; if (!show) src.t = {}; apply(); }
  };
  XL.touchVisible = function () { return !!touchEl && touchWanted; };
  addEventListener('touchstart', function () { XL.touchAuto(true); }, { passive: true });

  // ------------------------------------------------------------------ som
  let ac = null, master = null, noiseBuf = null;
  function audio() {
    if (!XL.soundOn) return null;
    if (!ac) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ac = new C();
      master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => audio(), { passive: true }));
  /**
   * Efeito sonoro. d = { w: onda ('square','triangle','sawtooth','sine','noise'),
   * f: [freq inicial, freq final], t: duração (s), v: volume, a: arpejo [semitons] }
   */
  XL.sfx = function (d) {
    const c = audio(); if (!c || !d) return;
    const t0 = c.currentTime, dur = d.t || 0.12, vol = (d.v || 0.25) * XL.sfxVol;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    g.connect(master);
    let s;
    if (d.w === 'noise') {
      s = c.createBufferSource(); s.buffer = noiseBuf;
      const fl = c.createBiquadFilter(); fl.type = 'bandpass';
      fl.frequency.setValueAtTime(d.f[0], t0);
      fl.frequency.exponentialRampToValueAtTime(Math.max(40, d.f[1]), t0 + dur);
      s.connect(fl); fl.connect(g);
    } else {
      s = c.createOscillator(); s.type = d.w || 'square';
      s.frequency.setValueAtTime(d.f[0], t0);
      if (d.a) {
        const step = dur / d.a.length;
        d.a.forEach((st, i) => s.frequency.setValueAtTime(d.f[0] * Math.pow(2, st / 12), t0 + i * step));
      } else s.frequency.exponentialRampToValueAtTime(Math.max(30, d.f[1]), t0 + dur);
      s.connect(g);
    }
    s.start(t0); s.stop(t0 + dur + 0.02);
  };
  XL.sfxVol = 1;

  // música simples em laço: { bpm, lead: 'C5 . E5 G5 ...', bass: '...', wave }
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function freq(n) {
    const m = /^([A-G])(#|b)?(\d)$/.exec(n); if (!m) return 0;
    let s = NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12;
    return 440 * Math.pow(2, (s - 69) / 12);
  }
  let song = null, songTimer = null, step = 0, nextT = 0;
  XL.musicOn = true;
  XL.music = function (s) {
    XL.musicStop();
    song = s; if (!s) return;
    song.tracks = s.voices.map(v => ({ notes: v.n.trim().split(/\s+/), w: v.w, v: v.v, o: v.o || 1 }));
    song.len = Math.max.apply(null, song.tracks.map(t => t.notes.length));
    step = 0; nextT = 0;
    songTimer = setInterval(tick, 50);
  };
  XL.musicStop = function () { if (songTimer) clearInterval(songTimer); songTimer = null; };
  function tick() {
    const c = ac; if (!c || !song || !XL.musicOn || c.state !== 'running') { nextT = 0; return; }
    const stepDur = 60 / song.bpm / 2;
    if (nextT < c.currentTime) nextT = c.currentTime + 0.05;
    while (nextT < c.currentTime + 0.25) {
      for (const tr of song.tracks) {
        const n = tr.notes[step % tr.notes.length];
        if (!n || n === '.' || n === '-') continue;
        let len = 1; while (tr.notes[(step + len) % tr.notes.length] === '-' && len < 16) len++;
        const f = freq(n); if (!f) continue;
        const o = c.createOscillator(), g = c.createGain();
        o.type = tr.w; o.frequency.value = f;
        const d = stepDur * len * 0.92, vol = tr.v * 0.6;
        g.gain.setValueAtTime(0.0001, nextT);
        g.gain.exponentialRampToValueAtTime(vol, nextT + 0.01);
        g.gain.setValueAtTime(vol, nextT + d * 0.6);
        g.gain.exponentialRampToValueAtTime(0.0001, nextT + d);
        o.connect(g); g.connect(master);
        o.start(nextT); o.stop(nextT + d + 0.02);
      }
      step = (step + 1) % song.len;
      nextT += stepDur;
    }
  }

  // ------------------------------------------------------------------ pixel art
  /**
   * Cria uma textura com quadros de pixel art.
   * frames: lista de quadros; cada quadro é uma lista de linhas (strings).
   * pal: mapa caractere -> cor ('#rrggbb'). '.' e ' ' são transparentes.
   * Quadros ficam lado a lado e recebem os nomes 0, 1, 2...
   */
  XL.sheet = function (scene, key, frames, pal) {
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const h = frames[0].length, w = Math.max.apply(null, frames[0].map(r => r.length));
    const tex = scene.textures.createCanvas(key, w * frames.length, h);
    const ctx = tex.getContext();
    frames.forEach((rows, fi) => {
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const c = pal[row[x]]; if (!c) continue;
          ctx.fillStyle = c; ctx.fillRect(fi * w + x, y, 1, 1);
        }
      });
      tex.add(fi, 0, fi * w, 0, w, h);
    });
    tex.refresh();
    return tex;
  };
  /** Espelha um quadro (lista de strings) horizontalmente. */
  XL.mirror = function (rows) { return rows.map(r => r.split('').reverse().join('')); };
  /** Desenha numa textura nova com uma função (ctx, w, h). */
  XL.paint = function (scene, key, w, h, fn) {
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const tex = scene.textures.createCanvas(key, w, h);
    fn(tex.getContext(), w, h);
    tex.refresh();
    return tex;
  };

  // ------------------------------------------------------------------ texto e menus
  XL.font = '"Roboto Condensed", "Arial Narrow", Roboto, Arial, sans-serif';
  XL.text = function (scene, x, y, s, size, color, opts) {
    const t = scene.add.text(x, y, s, Object.assign({
      fontFamily: XL.font, fontSize: (size || 10) + 'px', fontStyle: 'bold',
      color: color || '#ffffff', align: 'center'
    }, opts || {}));
    t.setResolution(4);
    return t;
  };

  /**
   * Menu vertical desenhado no Phaser (fixo na tela).
   * items: [{ label, sub?, action, disabled? }]; onBack: ao apertar B/Voltar.
   */
  XL.Menu = class {
    constructor(scene, o) {
      this.scene = scene; this.o = o;
      const W = scene.scale.width, H = scene.scale.height;
      const accent = o.accent || '#ff5cc8';
      this.items = o.items; this.sel = o.sel || 0;
      while (this.items[this.sel] && this.items[this.sel].disabled && this.sel < this.items.length - 1) this.sel++;
      const c = this.c = scene.add.container(0, 0).setScrollFactor(0).setDepth(1000);
      c.add(scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0));
      const rowH = 15, top = Math.max(10, Math.round(H / 2 - (o.items.length * rowH + 40 + (o.message ? 24 : 0)) / 2));
      const panelW = Math.min(W - 20, 300);
      const lines = o.message ? o.message.split('\n').length : 0;
      const panelH = (o.title ? 30 : 12) + lines * 11 + (lines ? 8 : 0) + o.items.length * rowH + 8;
      const px = Math.round(W / 2 - panelW / 2);
      const g = scene.add.graphics();
      g.fillStyle(o.panel || 0x0d0a1a, 0.96).fillRoundedRect(px, top, panelW, panelH, 6);
      g.lineStyle(1, Phaser.Display.Color.HexStringToColor(accent).color, 0.9).strokeRoundedRect(px + 0.5, top + 0.5, panelW - 1, panelH - 1, 6);
      c.add(g);
      if (o.title) c.add(XL.text(scene, W / 2, top + 7, o.title, 14, accent).setOrigin(0.5, 0));
      let y = top + (o.title ? 27 : 9);
      if (o.message) {
        c.add(XL.text(scene, W / 2, y, o.message, 9, '#c9c3de', { lineSpacing: 1 }).setOrigin(0.5, 0));
        y += lines * 11 + 8;
      }
      this.rows = o.items.map((it, i) => {
        const bg = scene.add.rectangle(W / 2, y + i * rowH + rowH / 2 - 1, panelW - 16, rowH - 2, 0xffffff, 0).setOrigin(0.5);
        const t = XL.text(scene, px + 16, y + i * rowH + 1, it.label, 10, it.disabled ? '#6b6480' : '#ffffff').setOrigin(0, 0);
        const s = it.sub ? XL.text(scene, px + panelW - 16, y + i * rowH + 2, it.sub, 9, it.disabled ? '#6b6480' : '#9d95b8').setOrigin(1, 0) : null;
        bg.setInteractive();
        bg.on('pointerdown', () => { if (this.dead) return; this.sel = i; this.paint(); this.choose(); });
        c.add(bg); c.add(t); if (s) c.add(s);
        return { bg, t };
      });
      this.accentNum = Phaser.Display.Color.HexStringToColor(accent).color;
      this.paint();
      this.dead = false;
      this.wait = 0.12;    // ignora o botão que abriu o menu
    }
    paint() {
      this.rows.forEach((r, i) => {
        const on = i === this.sel;
        r.bg.setFillStyle(this.accentNum, on ? 0.28 : 0);
        r.t.setText((on ? '▸ ' : '   ') + this.items[i].label);
      });
    }
    move(d) {
      const n = this.items.length;
      let s = this.sel;
      for (let k = 0; k < n; k++) { s = (s + d + n) % n; if (!this.items[s].disabled) break; }
      if (s !== this.sel) { this.sel = s; this.paint(); if (this.o.sfx) this.o.sfx('move'); }
    }
    choose() {
      const it = this.items[this.sel];
      if (!it || it.disabled) { if (it && it.why && this.o.onDisabled) this.o.onDisabled(it); return; }
      if (this.o.sfx) this.o.sfx('ok');
      this.close();
      it.action();
    }
    update(dt) {
      if (this.dead) return;
      if (this.wait > 0) { this.wait -= dt; return; }
      if (In.hit('up')) this.move(-1);
      if (In.hit('down')) this.move(1);
      if (In.hit('a') || In.hit('start')) this.choose();
      else if ((In.hit('b') || In.hit('back')) && this.o.onBack) { this.close(); this.o.onBack(); }
    }
    close() { if (this.dead) return; this.dead = true; this.c.destroy(); }
  };

  XL.fmtTime = function (ms) { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  XL.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  /** Resolução lógica: altura fixa em pixels, largura pela proporção da tela. */
  XL.size = function (h) {
    const r = Math.max(1.3, Math.min(2.4, innerWidth / Math.max(1, innerHeight)));
    return { w: Math.round(h * r / 2) * 2, h: h };
  };
})();
