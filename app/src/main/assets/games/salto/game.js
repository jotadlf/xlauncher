/* Salto Neon — plataforma 2D original, feito com Phaser 4. */
(function () {
  'use strict';
  const T = 16;                 // tamanho do bloco em pixels
  const MAP_H = 14;
  const LV = window.SALTO_LEVELS, ART = window.SALTO_ART, In = XL.input;
  const SIZE = XL.size(MAP_H * T);
  const W = SIZE.w, H = SIZE.h;

  // índices do conjunto de blocos
  const TI = { ground: 0, top: 1, brick: 2, prize: 3, used: 4, power: 5, oneway: 6, lava: 7, spikes: 8 };
  const SOLID = [TI.ground, TI.top, TI.brick, TI.prize, TI.used, TI.power];

  // ---------------------------------------------------------------- save
  const S = Object.assign({ unlocked: 0, best: {}, music: true }, XL.load('salto'));
  S.unlocked = Math.min(S.unlocked | 0, LV.length - 1);
  XL.musicOn = S.music !== false;
  function persist() { XL.store('salto', S); }

  // ---------------------------------------------------------------- som
  const SFX = {
    jump: { w: 'square', f: [330, 660], t: 0.12, v: 0.12 },
    gem: { w: 'square', f: [988, 0], a: [0, 7, 12], t: 0.14, v: 0.12 },
    stomp: { w: 'square', f: [220, 90], t: 0.12, v: 0.18 },
    hurt: { w: 'sawtooth', f: [400, 80], t: 0.3, v: 0.16 },
    bump: { w: 'triangle', f: [140, 90], t: 0.08, v: 0.25 },
    break: { w: 'noise', f: [1800, 300], t: 0.22, v: 0.35 },
    power: { w: 'square', f: [523, 0], a: [0, 4, 7, 12, 16, 19, 24], t: 0.42, v: 0.12 },
    win: { w: 'square', f: [523, 0], a: [0, 4, 7, 12, 7, 12, 16, 24], t: 0.8, v: 0.12 },
    spark: { w: 'sawtooth', f: [900, 1800], t: 0.08, v: 0.08 },
    spring: { w: 'triangle', f: [200, 900], t: 0.22, v: 0.25 },
    flag: { w: 'square', f: [659, 0], a: [0, 5, 12], t: 0.24, v: 0.1 },
    crumble: { w: 'noise', f: [500, 120], t: 0.25, v: 0.25 },
    bossHit: { w: 'square', f: [180, 60], t: 0.25, v: 0.22 },
    bolt: { w: 'noise', f: [4000, 200], t: 0.35, v: 0.3 },
    quake: { w: 'noise', f: [160, 40], t: 0.5, v: 0.4 },
    move: { w: 'square', f: [660, 660], t: 0.04, v: 0.06 },
    ok: { w: 'square', f: [880, 1320], t: 0.07, v: 0.08 }
  };
  const sfx = n => XL.sfx(SFX[n]);

  const SONGS = {
    vale: { bpm: 132, voices: [
      { w: 'square', v: 0.05, n: 'E5 - G5 - A5 - G5 E5 D5 - E5 - C5 - D5 - E5 - G5 - A5 - C6 - B5 A5 G5 - E5 - - - . . E5 - G5 - A5 - G5 E5 D5 - E5 - C5 - D5 E5 D5 C5 A4 - C5 - - - - - . .' },
      { w: 'triangle', v: 0.12, n: 'C3 . G3 . C3 . G3 . A2 . E3 . A2 . E3 . F2 . C3 . F2 . C3 . G2 . D3 . G2 . D3 . C3 . G3 . C3 . G3 . A2 . E3 . A2 . E3 . F2 . C3 . G2 . D3 . C3 . G3 . C3 . . .' }
    ] },
    caverna: { bpm: 112, voices: [
      { w: 'triangle', v: 0.1, n: 'A4 . . C5 . . E5 . D5 . . C5 . B4 . . A4 . . C5 . . E5 . G5 - - E5 - - - . F4 . . A4 . . C5 . B4 . . A4 . G4 . . E4 - - - - - . . . . . . . .' },
      { w: 'square', v: 0.035, n: 'A2 - A2 - A2 - A2 - A2 - A2 - A2 - A2 - F2 - F2 - F2 - F2 - E2 - E2 - E2 - E2 -' }
    ] },
    fortaleza: { bpm: 148, voices: [
      { w: 'sawtooth', v: 0.035, n: 'D5 . D5 F5 . D5 G5 . A5 . G5 F5 E5 . C5 . D5 . D5 F5 . D5 G5 . A5 C6 A5 G5 A5 - - . Bb4 . Bb4 D5 . Bb4 C5 . D5 . C5 Bb4 A4 . F4 . G4 . A4 . Bb4 . C5 . D5 - - - - - . .' },
      { w: 'triangle', v: 0.12, n: 'D2 D3 D2 D3 D2 D3 D2 D3 D2 D3 D2 D3 C2 C3 C2 C3 D2 D3 D2 D3 D2 D3 D2 D3 F2 F3 F2 F3 A2 A3 A2 A3 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 C2 C3 C2 C3 C2 C3 C2 C3 D2 D3 D2 D3 D2 D3 D2 D3 A1 A2 A1 A2 A1 A2 A1 A2' }
    ] },
    chefe: { bpm: 168, voices: [
      { w: 'square', v: 0.045, n: 'E5 E5 . E5 G5 . E5 . D5 D5 . D5 F5 . D5 . C5 C5 . C5 E5 . C5 . B4 . D5 . F5 . G#5 .' },
      { w: 'triangle', v: 0.13, n: 'E2 E3 E2 E3 E2 E3 E2 E3 D2 D3 D2 D3 D2 D3 D2 D3 C2 C3 C2 C3 C2 C3 C2 C3 B1 B2 B1 B2 E2 E3 E2 E3' }
    ] },
    titulo: { bpm: 120, voices: [
      { w: 'square', v: 0.045, n: 'C5 . E5 . G5 . C6 - - . B5 . G5 . E5 . F5 . A5 . C6 . F6 - - . E6 . C6 . A5 . G5 - - - - - . .' },
      { w: 'triangle', v: 0.12, n: 'C3 . C3 . C3 . C3 . E3 . E3 . E3 . E3 . F3 . F3 . F3 . F3 . G3 . G3 . G3 . G3 .' }
    ] }
  };
  function songFor(theme) { return theme === 'caverna' ? SONGS.caverna : (theme === 'fortaleza' || theme === 'tempestade') ? SONGS.fortaleza : SONGS.vale; }

  // ---------------------------------------------------------------- texturas
  function makeTextures(scene) {
    if (scene.textures.exists('hero')) return;
    XL.sheet(scene, 'hero', ART.hero, ART.heroPal);
    XL.sheet(scene, 'heroP', ART.hero, ART.heroPalP);
    XL.sheet(scene, 'gosma', ART.gosma, ART.gosmaPal);
    XL.sheet(scene, 'espinho', ART.espinho, ART.espinhoPal);
    XL.sheet(scene, 'morcego', ART.morcego, ART.morcegoPal);
    XL.sheet(scene, 'gem', ART.gem, ART.gemPal);
    XL.sheet(scene, 'heart', ART.heart, ART.heartPal);
    XL.sheet(scene, 'orb', ART.orb, ART.orbPal);
    XL.sheet(scene, 'spark', ART.spark, ART.sparkPal);
    XL.sheet(scene, 'spring', ART.spring, ART.springPal);
    XL.sheet(scene, 'flag', ART.flag, ART.flagPal);
    XL.sheet(scene, 'stal', ART.stal, ART.stalPal);
    XL.sheet(scene, 'rock', ART.rock, ART.rockPal);
    XL.sheet(scene, 'besouro', ART.besouro, ART.besouroPal);
    XL.sheet(scene, 'nucleo', ART.nucleo, ART.nucleoPal);
    XL.paint(scene, 'px', 2, 2, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 2, 2); });
    XL.paint(scene, 'portal', 16, 32, (c) => {
      for (let i = 0; i < 6; i++) {
        c.strokeStyle = ['#ff5cc8', '#b46bff', '#5af0dc', '#ff5cc8', '#ffffff', '#b46bff'][i];
        c.lineWidth = 1;
        c.beginPath(); c.ellipse(8, 16, 7 - i, 15 - i * 2, 0, 0, Math.PI * 2); c.stroke();
      }
    });
    XL.paint(scene, 'plat', 16, 8, c => {
      c.fillStyle = '#1a1030'; c.fillRect(0, 0, 16, 8);
      c.fillStyle = '#ffd04a'; c.fillRect(1, 1, 14, 3);
      c.fillStyle = '#c9902a'; c.fillRect(1, 4, 14, 3);
      c.fillStyle = '#1a1030'; c.fillRect(5, 2, 1, 4); c.fillRect(10, 2, 1, 4);
    });
    XL.paint(scene, 'mover', 48, 8, c => {
      c.fillStyle = '#1a1030'; c.fillRect(0, 0, 48, 8);
      c.fillStyle = '#5af0dc'; c.fillRect(1, 1, 46, 3);
      c.fillStyle = '#1f9f9a'; c.fillRect(1, 4, 46, 3);
      c.fillStyle = '#ffffff'; for (let x = 4; x < 46; x += 8) c.fillRect(x, 2, 3, 1);
    });
    XL.paint(scene, 'pole', 2, 30, c => { c.fillStyle = '#c9c3de'; c.fillRect(0, 0, 2, 30); });
    XL.paint(scene, 'bolt', 12, 224, c => {
      let x = 6;
      for (let y = 0; y < 224; y += 8) {
        const nx = 3 + Math.floor(Math.random() * 6);
        c.strokeStyle = '#fff36b'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, y + 8); c.stroke();
        c.strokeStyle = '#ffffff'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, y + 8); c.stroke();
        x = nx;
      }
    });
  }

  function makeTiles(scene, theme) {
    const th = ART.themes[theme];
    const key = 'tiles_' + theme;
    if (scene.textures.exists(key)) return key;
    XL.paint(scene, key, T * 9, T, (c) => {
      const px = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
      // 0 chão
      let o = 0;
      px(o, 0, T, T, th.ground);
      for (let i = 0; i < 6; i++) px(o + ((i * 7) % 14) + 1, ((i * 5) % 13) + 1, 2, 2, th.groundDark);
      // 1 chão com topo
      o = T;
      px(o, 0, T, T, th.ground);
      px(o, 0, T, 4, th.top); px(o, 4, T, 2, th.topDark);
      for (let x = 1; x < T; x += 4) px(o + x, 6, 2, 2, th.topDark);
      px(o + 3, 10, 2, 2, th.groundDark); px(o + 11, 12, 2, 2, th.groundDark);
      // 2 tijolo
      o = T * 2;
      px(o, 0, T, T, '#1a1030');
      for (let r = 0; r < 4; r++) {
        const off = r % 2 ? 4 : 0;
        for (let k = -1; k < 2; k++) {
          const bx = o + off + k * 8;
          const x0 = Math.max(o, bx + 1), x1 = Math.min(o + T, bx + 8);
          if (x1 > x0) px(x0, r * 4 + 1, x1 - x0, 3, th.brick);
        }
      }
      // 3 bloco-prêmio (cristal)
      o = T * 3;
      px(o, 0, T, T, '#1a1030'); px(o + 1, 1, 14, 14, '#1f9f9a'); px(o + 2, 2, 12, 12, '#2fc4b8');
      px(o + 1, 1, 2, 2, '#5af0dc'); px(o + 13, 1, 2, 2, '#5af0dc'); px(o + 1, 13, 2, 2, '#5af0dc'); px(o + 13, 13, 2, 2, '#5af0dc');
      for (let k = 0; k < 4; k++) { px(o + 7 - k, 4 + k, 2 + k * 2, 1, '#ffffff'); px(o + 7 - k, 11 - k, 2 + k * 2, 1, k === 0 ? '#c9f7f2' : '#ffffff'); }
      px(o + 6, 6, 2, 2, '#5af0dc');
      // 4 usado
      o = T * 4;
      px(o, 0, T, T, '#1a1030'); px(o + 1, 1, 14, 14, '#6b6480'); px(o + 3, 3, 2, 2, '#1a1030'); px(o + 11, 3, 2, 2, '#1a1030'); px(o + 3, 11, 2, 2, '#1a1030'); px(o + 11, 11, 2, 2, '#1a1030');
      // 5 bloco de faísca
      o = T * 5;
      px(o, 0, T, T, '#1a1030'); px(o + 1, 1, 14, 14, '#ff8a2a'); px(o + 2, 12, 12, 2, '#b8481c');
      px(o + 8, 2, 3, 2, '#fff36b'); px(o + 6, 4, 3, 2, '#fff36b'); px(o + 4, 6, 8, 2, '#fff36b'); px(o + 7, 8, 3, 2, '#fff36b'); px(o + 5, 10, 3, 2, '#fff36b');
      // 6 plataforma fina
      o = T * 6;
      px(o, 0, T, 5, '#1a1030'); px(o, 1, T, 2, th.top); px(o + 2, 5, 2, 4, '#1a1030'); px(o + 12, 5, 2, 4, '#1a1030');
      // 7 lava
      o = T * 7;
      px(o, 0, T, T, '#ff5a1f'); px(o, 0, T, 3, '#ffd04a'); px(o + 3, 6, 4, 2, '#ffb13b'); px(o + 10, 10, 4, 2, '#ffb13b');
      // 8 espinhos
      o = T * 8;
      for (let k = 0; k < 4; k++) {
        for (let y = 0; y < 8; y++) {
          const w = Math.max(1, Math.round((y + 1) / 2));
          px(o + k * 4 + 2 - Math.floor(w / 2), 8 + y, w, 1, y < 2 ? '#ffffff' : '#c9c3de');
        }
      }
    });
    return key;
  }

  function makeBackground(scene, theme) {
    const th = ART.themes[theme];
    if (scene.textures.exists('near_' + theme)) return;
    XL.paint(scene, 'sky_' + theme, 4, H, (c) => {
      const gr = c.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, th.sky[0]); gr.addColorStop(0.6, th.sky[1]); gr.addColorStop(1, th.sky[2]);
      c.fillStyle = gr; c.fillRect(0, 0, 4, H);
    });
    const BW = 512;
    XL.paint(scene, 'far_' + theme, BW, H, (c) => {
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      if (th.stars) for (let i = 0; i < 70; i++) { c.fillStyle = rnd() > 0.8 ? '#ffffff' : '#8a7ac0'; c.fillRect(Math.floor(rnd() * BW), Math.floor(rnd() * H * 0.6), 1, 1); }
      c.fillStyle = th.far;
      if (th.clouds) {
        for (let i = 0; i < 9; i++) { const x = rnd() * BW, y = 40 + rnd() * 110, r = 10 + rnd() * 18; c.beginPath(); c.arc(x, y, r, 0, 7); c.arc(x + r, y + 4, r * 0.8, 0, 7); c.arc(x - r, y + 5, r * 0.7, 0, 7); c.fill(); }
      } else if (th.crystals) {
        for (let x = 0; x < BW; x += 24) { const h = 30 + rnd() * 60; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 12, h); c.lineTo(x + 24, 0); c.fill(); }
        for (let x = 0; x < BW; x += 30) { const h = 20 + rnd() * 70; c.beginPath(); c.moveTo(x, H); c.lineTo(x + 15, H - h); c.lineTo(x + 30, H); c.fill(); }
      } else if (th.towers) {
        for (let x = 0; x < BW; x += 40 + Math.floor(rnd() * 30)) { const w = 16 + rnd() * 18, h = 70 + rnd() * 90; c.fillRect(x, H - h, w, h); for (let k = 0; k < w; k += 6) c.fillRect(x + k, H - h - 4, 3, 4); }
      } else {
        c.beginPath(); c.moveTo(0, H);
        for (let x = 0; x <= BW; x += 16) c.lineTo(x, H - 80 - Math.sin(x / BW * Math.PI * 4) * 26 - rnd() * 8);
        c.lineTo(BW, H); c.fill();
      }
    });
    XL.paint(scene, 'near_' + theme, BW, H, (c) => {
      let seed = 3;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      c.fillStyle = th.near;
      if (th.city) {
        for (let x = 0; x < BW; x += 22 + Math.floor(rnd() * 16)) {
          const w = 18 + rnd() * 16, h = 40 + rnd() * 80; c.fillRect(x, H - h, w, h);
          c.fillStyle = rnd() > 0.5 ? '#ff5cc8' : '#5af0dc';
          for (let wy = H - h + 6; wy < H - 10; wy += 8) for (let wx = x + 3; wx < x + w - 3; wx += 6) if (rnd() > 0.55) c.fillRect(wx, wy, 2, 3);
          c.fillStyle = th.near;
        }
      } else if (th.clouds) {
        for (let i = 0; i < 6; i++) { const x = rnd() * BW, y = 150 + rnd() * 60, r = 14 + rnd() * 16; c.beginPath(); c.arc(x, y, r, 0, 7); c.arc(x + r, y + 2, r, 0, 7); c.fill(); }
      } else if (th.crystals) {
        for (let x = 0; x < BW; x += 46) { const h = 30 + rnd() * 40; c.beginPath(); c.moveTo(x, H); c.lineTo(x + 10, H - h); c.lineTo(x + 20, H); c.fill(); c.fillStyle = '#5af0dc'; c.fillRect(x + 9, H - h + 6, 2, 6); c.fillStyle = th.near; }
      } else if (th.towers) {
        for (let x = 0; x < BW; x += 70) { c.fillRect(x, H - 60, 50, 60); for (let k = 0; k < 50; k += 10) c.fillRect(x + k, H - 66, 6, 6); c.fillStyle = '#ffd04a'; c.fillRect(x + 22, H - 46, 4, 8); c.fillStyle = th.near; }
      } else {
        c.beginPath(); c.moveTo(0, H);
        for (let x = 0; x <= BW; x += 8) c.lineTo(x, H - 46 - Math.sin(x / BW * Math.PI * 6 + 1) * 14);
        c.lineTo(BW, H); c.fill();
      }
    });
  }

  // ---------------------------------------------------------------- cena: título
  class Title extends Phaser.Scene {
    constructor() { super('title'); }
    create(data) {
      makeTextures(this);
      makeBackground(this, 'cidade');
      this.add.image(0, 0, 'sky_cidade').setOrigin(0).setDisplaySize(W, H);
      this.far = this.add.tileSprite(0, 0, W, H, 'far_cidade').setOrigin(0);
      this.near = this.add.tileSprite(0, 0, W, H, 'near_cidade').setOrigin(0);
      const t1 = XL.text(this, W / 2, 36, 'SALTO', 34, '#5af0dc').setOrigin(0.5);
      const t2 = XL.text(this, W / 2, 66, 'NEON', 34, '#ff5cc8').setOrigin(0.5);
      t1.setShadow(0, 0, '#5af0dc', 8, false, true); t2.setShadow(0, 0, '#ff5cc8', 8, false, true);
      this.hero = this.add.sprite(W / 2, 98, 'hero', 0);
      this.tweens.add({ targets: this.hero, y: 92, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      XL.music(SONGS.titulo);
      XL.playing(false);
      if (data && data.levels) this.levels(); else this.main();
      XL.ready();
    }
    main() {
      this.menu = new XL.Menu(this, {
        title: '', accent: '#5af0dc',
        items: [
          { label: 'Jogar', action: () => this.levels() },
          { label: 'Música: ' + (XL.musicOn ? 'ligada' : 'desligada'), action: () => { toggleMusic(); this.main(); } },
          { label: 'Sair', action: () => XL.exit() }
        ],
        sfx, onBack: () => XL.exit()
      });
      this.menu.c.y = 34;
    }
    levels() {
      const items = LV.map((l, i) => {
        const b = S.best[i];
        const open = i <= S.unlocked;
        return {
          label: (i + 1) + '. ' + l.name + (l.boss ? '  ☠' : ''),
          sub: !open ? 'bloqueada' : b ? XL.fmtTime(b.t) + '  ◆ ' + b.g : 'nova',
          disabled: !open, why: true,
          action: () => this.scene.start('play', { lv: i })
        };
      });
      this.menu = new XL.Menu(this, {
        title: 'Escolha a fase', accent: '#ff5cc8', items, sel: Math.min(S.unlocked, LV.length - 1),
        message: 'Ⓐ pula (segure: mais alto)  ·  Ⓑ corre  ·  Ⓧ faísca  ·  START pausa',
        sfx, onBack: () => this.main(),
        onDisabled: () => sfx('bump')
      });
    }
    update(time, delta) {
      In.poll();
      this.far.tilePositionX += delta * 0.006;
      this.near.tilePositionX += delta * 0.02;
      if (this.menu) this.menu.update(delta / 1000);
    }
  }

  function toggleMusic() {
    XL.musicOn = !XL.musicOn; S.music = XL.musicOn; persist();
  }

  // ---------------------------------------------------------------- cena: jogo
  class Play extends Phaser.Scene {
    constructor() { super('play'); }

    init(data) {
      this.lv = Math.max(0, Math.min(LV.length - 1, data.lv | 0));
      this.cp = data.cp || null;              // bandeira de retorno {x,y}
      this.elapsed = data.elapsed || 0;
      this.L = LV[this.lv];
      this.state = 'play'; this.stateT = 0;
      this.paused = false; this.menu = null;
      this.hearts = 3; this.gems = 0; this.totalGems = 0;
      this.powered = !!data.powered;
      this.invuln = 0; this.coyote = 0; this.jumpBuf = 0; this.jumpHeld = false;
      this.facing = 1; this.walkT = 0; this.headHits = [];
      this.sparkCd = 0; this.arena = false; this.boss = null; this.bossDead = false;
    }

    create() {
      const L = this.L, th = this.L.theme;
      makeTextures(this);
      makeBackground(this, th);
      const tilesKey = makeTiles(this, th);
      const rows = L.rows;
      const mapW = this.mapW = rows[0].length;

      // fundo
      this.add.image(0, 0, 'sky_' + th).setOrigin(0).setDisplaySize(W, H).setScrollFactor(0);
      this.far = this.add.tileSprite(0, 0, W, H, 'far_' + th).setOrigin(0).setScrollFactor(0);
      this.near = this.add.tileSprite(0, 0, W, H, 'near_' + th).setOrigin(0).setScrollFactor(0);

      // mapa
      const data = [];
      this.objs = [];
      for (let y = 0; y < MAP_H; y++) {
        const r = [];
        for (let x = 0; x < mapW; x++) {
          const ch = rows[y][x] || ' ';
          let t = -1;
          switch (ch) {
            case '#': t = (y > 0 && rows[y - 1][x] === '#') ? TI.ground : TI.top; break;
            case '=': t = TI.brick; break;
            case '*': t = TI.prize; this.totalGems++; break;
            case '!': t = TI.power; break;
            case '-': t = TI.oneway; break;
            case 'L': t = TI.lava; break;
            case '^': t = TI.spikes; break;
            case ' ': break;
            default: this.objs.push({ ch, x, y });
          }
          r.push(t);
        }
        data.push(r);
      }
      const map = this.map = this.make.tilemap({ data, tileWidth: T, tileHeight: T });
      const ts = map.addTilesetImage(tilesKey, tilesKey, T, T, 0, 0);
      const layer = this.layer = map.createLayer(0, ts, 0, 0);
      layer.setCollision(SOLID.concat([TI.oneway]));
      layer.forEachTile(t => { if (t.index === TI.oneway) t.setCollision(false, false, true, false); });
      // lava sobe até a linha de baixo da lacuna
      layer.forEachTile(t => { if (t.index === TI.lava) { const up = layer.getTileAt(t.x, t.y - 1); if (!up) map.putTileAt(TI.lava, t.x, t.y - 1); } });

      this.physics.world.gravity.y = 600;
      this.physics.world.setBounds(0, 0, mapW * T, MAP_H * T + 200, true, true, false, false);

      // grupos
      this.enemies = this.physics.add.group();
      this.flyers = this.physics.add.group({ allowGravity: false });
      this.items = this.physics.add.group({ allowGravity: false });
      this.fallers = this.physics.add.group({ allowGravity: false, immovable: true });
      this.movers = this.physics.add.group({ allowGravity: false, immovable: true });
      this.springs = this.physics.add.staticGroup();
      this.sparks = this.physics.add.group({ allowGravity: false });
      this.hazards = this.physics.add.group({ allowGravity: false });
      this.stals = [];
      this.flags = [];
      this.portal = null;
      this.arenaX = -1;

      let start = { x: 2 * T, y: 11 * T };
      for (const o of this.objs) {
        const cx = o.x * T + T / 2, by = (o.y + 1) * T;
        switch (o.ch) {
          case 'P': start = { x: cx, y: by }; break;
          case 'o': this.addItem('gem', cx, o.y * T + T / 2); this.totalGems++; break;
          case 'h': this.addItem('heart', cx, o.y * T + T / 2); break;
          case 'e': this.addWalker('gosma', cx, by); break;
          case 's': this.addWalker('espinho', cx, by); break;
          case 'b': this.addBat(cx, o.y * T + T / 2); break;
          case 'v': { const p = this.fallers.create(cx, o.y * T + 4, 'plat'); p.home = { x: p.x, y: p.y }; p.t = -1; p.body.setSize(16, 8); break; }
          case 'm': { const p = this.movers.create(o.x * T + 24, o.y * T + 4, 'mover'); p.home = p.x; p.dir = 1; p.body.setSize(48, 8); p.body.friction.x = 1; break; }
          case 'j': { const s = this.springs.create(cx, by - 8, 'spring', 0); s.body.setSize(14, 8).setOffset(1, 8); s.refreshBody(); break; }
          case 'c': {
            const pole = this.add.image(cx - 4, by, 'pole').setOrigin(0, 1);
            const f = this.add.sprite(cx - 3, by - 28, 'flag', 0).setOrigin(0, 0);
            const on = this.cp && Math.abs(this.cp.x - cx) < 2;
            if (on) f.setFrame(1);
            this.flags.push({ x: cx, y: by, f, on, pole });
            break;
          }
          case 'V': { const s = this.physics.add.sprite(cx, o.y * T, 'stal', 0).setOrigin(0.5, 0); s.body.allowGravity = false; s.body.setSize(8, 10).setOffset(2, 0); s.state = 0; this.stals.push(s); break; }
          case 'F': this.portalPos = { x: cx, y: by }; break;
          case 'A': this.arenaX = o.x; break;
          case 'K': this.bossPos = { x: cx, y: by }; break;
        }
      }
      if (this.portalPos && !this.L.boss) this.makePortal();

      // herói
      const p = this.player = this.physics.add.sprite(start.x, start.y, 'hero', 0).setOrigin(0.5, 1).setDepth(10);
      p.body.setSize(11, 14).setOffset(2.5, 2);
      p.body.setMaxVelocityY(330);
      p.setCollideWorldBounds(true);
      if (this.cp) { p.x = this.cp.x; p.y = this.cp.y; }

      // colisões
      this.physics.add.collider(p, layer, (pl, tile) => {
        if (pl.body.blocked.up && tile.pixelY + T <= pl.body.top + 2) this.headHits.push(tile);
      });
      this.physics.add.collider(this.enemies, layer);
      this.physics.add.collider(this.items, layer);
      const oneWay = (pl, plat) => pl.body.velocity.y >= 0 && pl.body.bottom <= plat.body.top + 6;
      this.physics.add.collider(p, this.fallers, (pl, plat) => { if (plat.t < 0) { plat.t = 0.45; sfx('crumble'); } }, oneWay);
      this.physics.add.collider(p, this.movers, null, oneWay);
      this.physics.add.collider(this.enemies, this.movers);
      this.physics.add.overlap(p, this.springs, (pl, s) => this.bounce(s));
      this.physics.add.overlap(p, this.enemies, (pl, e) => this.touchEnemy(e));
      this.physics.add.overlap(p, this.flyers, (pl, e) => this.touchEnemy(e));
      this.physics.add.overlap(p, this.items, (pl, it) => this.collect(it));
      this.physics.add.overlap(p, this.hazards, (pl, h) => this.hurt(h.x));
      this.physics.add.overlap(this.sparks, this.enemies, (s, e) => { this.killEnemy(e); s.destroy(); });
      this.physics.add.overlap(this.sparks, this.flyers, (s, e) => { this.killEnemy(e); s.destroy(); });

      // partículas
      this.fx = this.add.particles(0, 0, 'px', {
        speed: { min: 30, max: 110 }, angle: { min: 0, max: 360 }, lifespan: 500,
        scale: { start: 1.2, end: 0 }, emitting: false
      }).setDepth(20);

      // câmera
      this.cam = this.cameras.main;
      this.camMin = 0; this.camMax = mapW * T;
      this.cam.setBounds(0, 0, mapW * T, MAP_H * T);
      this.cam.scrollX = XL.clamp(p.x - W * 0.4, 0, mapW * T - W);
      this.cam.roundPixels = true;

      this.makeHud();
      XL.touch({ buttons: [['a', 'Ⓐ'], ['b', 'Ⓑ'], ['x', 'Ⓧ']] });
      XL.onAppPause = () => { if (!this.paused && this.state === 'play') this.openPause(); };
      XL.music(songFor(this.L.theme));
      XL.playing(true);
      this.banner(this.lv + 1 + '. ' + this.L.name);
      this.events.once('shutdown', () => { XL.onAppPause = null; });
    }

    // ---------------------------------------------------------------- objetos
    addItem(kind, x, y) {
      const it = this.items.create(x, y, kind, 0);
      it.kind = kind; it.body.setAllowGravity(false);
      if (kind === 'gem') this.tweens.add({ targets: it, y: y - 2, duration: 600 + Math.random() * 200, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      return it;
    }
    addWalker(kind, x, by) {
      const e = this.enemies.create(x, by, kind, 0).setOrigin(0.5, 1);
      e.kind = kind; e.dir = -1; e.active2 = false; e.anim = Math.random();
      if (kind === 'gosma') e.body.setSize(13, 9).setOffset(1.5, 3);
      else e.body.setSize(12, 12).setOffset(2, 3);
      e.body.setAllowGravity(false); e.body.moves = false;
      return e;
    }
    addBat(x, y) {
      const e = this.flyers.create(x, y, 'morcego', 0);
      e.kind = 'morcego'; e.home = { x, y }; e.t = Math.random() * 6; e.active2 = false; e.anim = 0;
      e.body.setSize(12, 8).setOffset(2, 2);
      return e;
    }
    makePortal() {
      if (this.portal || !this.portalPos) return;
      const pp = this.portalPos;
      this.portal = this.add.image(pp.x, pp.y, 'portal').setOrigin(0.5, 1).setDepth(5);
      this.tweens.add({ targets: this.portal, scaleX: 0.8, duration: 400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }

    makeHud() {
      const hud = this.hud = this.add.container(0, 0).setScrollFactor(0).setDepth(900);
      this.heartIcons = [];
      for (let i = 0; i < 5; i++) { const h = this.add.image(8 + i * 10, 8, 'heart', 0).setOrigin(0); hud.add(h); this.heartIcons.push(h); }
      this.gemIcon = this.add.image(8, 20, 'gem', 0).setOrigin(0); hud.add(this.gemIcon);
      this.gemText = XL.text(this, 19, 18, '0', 10, '#5af0dc').setOrigin(0); hud.add(this.gemText);
      this.powIcon = this.add.image(56, 25, 'orb', 0).setScale(0.8); hud.add(this.powIcon);
      this.timeText = XL.text(this, W - 8, 6, '0:00', 10, '#ffffff').setOrigin(1, 0); hud.add(this.timeText);
      this.bossBar = this.add.graphics(); hud.add(this.bossBar);
    }
    drawHud() {
      for (let i = 0; i < 5; i++) { this.heartIcons[i].setVisible(i < Math.max(this.hearts, 3)); this.heartIcons[i].setAlpha(i < this.hearts ? 1 : 0.25); }
      this.gemText.setText(String(this.gems));
      this.powIcon.setVisible(this.powered);
      this.timeText.setText(XL.fmtTime(this.elapsed * 1000));
      this.timeText.x = XL.touchVisible() ? W - 30 : W - 8;
      const b = this.boss;
      this.bossBar.clear();
      if (b && !this.bossDead) {
        const bw = 120, x = W / 2 - bw / 2;
        this.bossBar.fillStyle(0x000000, 0.6).fillRect(x - 1, H - 12, bw + 2, 6);
        this.bossBar.fillStyle(0xff5c7a, 1).fillRect(x, H - 11, bw * b.hp / b.maxHp, 4);
      }
    }
    banner(s) {
      const t = XL.text(this, W / 2, H * 0.32, s, 16, '#ffffff').setOrigin(0.5).setScrollFactor(0).setDepth(950);
      t.setShadow(0, 0, '#ff5cc8', 6, false, true);
      this.tweens.add({ targets: t, alpha: 0, delay: 1300, duration: 600, onComplete: () => t.destroy() });
    }
    burst(x, y, color, n) {
      this.fx.setParticleTint ? this.fx.setParticleTint(color) : (this.fx.particleTint = color);
      this.fx.explode(n, x, y);
    }
    pop(x, y, s, color) {
      const t = XL.text(this, x, y, s, 9, color || '#ffffff').setOrigin(0.5).setDepth(30);
      this.tweens.add({ targets: t, y: y - 16, alpha: 0, duration: 600, onComplete: () => t.destroy() });
    }

    // ---------------------------------------------------------------- laço
    update(time, delta) {
      In.poll();
      const dt = Math.min(delta / 1000, 1 / 30);
      if (this.menu) { this.menu.update(dt); if (this.menu && this.menu.dead) this.menu = null; return; }
      if (this.paused) return;
      if ((In.hit('start') || In.hit('back')) && this.state === 'play') { this.openPause(); return; }

      if (this.state === 'dead') {
        this.stateT += dt;
        if (this.stateT > 1.4) this.scene.restart({ lv: this.lv, cp: this.cp, elapsed: this.elapsed });
        return;
      }
      if (this.state === 'win') {
        this.stateT += dt;
        this.player.body.setVelocityX(this.player.body.velocity.x * 0.9);
        if (this.stateT > 1.3 && !this.menu) this.levelDone();
        return;
      }
      this.elapsed += dt;
      this.updatePlayer(dt);
      this.updateHead();
      this.updateEnemies(dt);
      this.updatePlatforms(dt);
      this.updateStals(dt);
      this.updateSparks(dt);
      this.updateBoss(dt);
      this.checkFlags();
      this.updateCamera(dt);
      this.drawHud();
    }

    updatePlayer(dt) {
      const p = this.player, b = p.body;
      const onGround = b.blocked.down || b.touching.down;
      const dir = In.dx();
      const run = In.down('b') || In.down('y') || In.down('r');
      const maxV = run ? 152 : 100;
      const accel = onGround ? 770 : 480;
      let vx = b.velocity.x;
      if (dir !== 0) {
        this.facing = dir;
        vx += dir * accel * dt;
        if (Math.abs(vx) > maxV) vx = onGround ? vx - (vx - dir * maxV) * Math.min(1, 10 * dt) : dir * Math.max(Math.abs(vx) - 64 * dt, maxV);
      } else {
        const f = (onGround ? 670 : 130) * dt;
        vx = Math.abs(vx) <= f ? 0 : vx - f * Math.sign(vx);
      }
      b.setVelocityX(vx);

      if (onGround) this.coyote = 0.1; else this.coyote -= dt;
      if (In.hit('a') || In.hit('up')) this.jumpBuf = 0.12; else this.jumpBuf -= dt;
      this.jumpHeld = In.down('a') || In.down('up');
      if (this.jumpBuf > 0 && this.coyote > 0) {
        b.setVelocityY(Math.abs(vx) > 130 ? -262 : -250);
        this.jumpBuf = 0; this.coyote = 0;
        sfx('jump');
      }
      if (!this.jumpHeld && b.velocity.y < -96) b.setVelocityY(-96);

      // faísca
      this.sparkCd -= dt;
      if (this.powered && In.hit('x') && this.sparkCd <= 0 && this.sparks.countActive() < 2) {
        const s = this.sparks.create(p.x + this.facing * 8, p.y - 8, 'spark', 0);
        s.setFlipX(this.facing < 0); s.body.setVelocityX(this.facing * 260); s.life = 0.6; s.body.setSize(8, 6);
        this.sparkCd = 0.22; sfx('spark');
      }

      // aparência
      p.setFlipX(this.facing < 0);
      const tex = this.powered ? 'heroP' : 'hero';
      if (p.texture.key !== tex) p.setTexture(tex);
      if (!onGround) p.setFrame(3);
      else if (Math.abs(vx) > 8) { this.walkT += Math.abs(vx) * dt * 0.09; p.setFrame(1 + (Math.floor(this.walkT) % 2)); }
      else p.setFrame(0);
      if (this.invuln > 0) { this.invuln -= dt; p.setAlpha(Math.floor(this.invuln * 14) % 2 ? 0.35 : 1); } else p.setAlpha(1);

      // espinhos e lava
      const tl = Math.floor((b.left + 1) / T), tr = Math.floor((b.right - 1) / T), ty = Math.floor((b.bottom - 1) / T);
      for (let tx = tl; tx <= tr; tx++) {
        const t = this.layer.getTileAt(tx, ty);
        if (t && t.index === TI.spikes && b.bottom > ty * T + 9) { this.hurt(tx * T + 8); break; }
        if (t && t.index === TI.lava && b.bottom > ty * T + 5) { this.die(); return; }
      }
      if (p.y > MAP_H * T + 24) this.die();

      // portal
      if (this.portal && Math.abs(p.x - this.portal.x) < 9 && p.y > this.portal.y - 34 && p.y <= this.portal.y + 2) this.win();
    }

    updateHead() {
      if (!this.headHits.length) return;
      const p = this.player;
      let best = null, bd = 1e9;
      for (const t of this.headHits) { const d = Math.abs(t.pixelX + T / 2 - p.x); if (d < bd) { bd = d; best = t; } }
      this.headHits = [];
      if (best) this.bump(best);
    }

    bump(t) {
      const x = t.pixelX + T / 2, y = t.pixelY;
      if (t.index === TI.prize) {
        this.map.putTileAt(TI.used, t.x, t.y);
        this.gems++; sfx('gem'); this.pop(x, y - 6, '+1', '#5af0dc');
        this.burst(x, y, 0x5af0dc, 10);
        this.kickTile(t);
      } else if (t.index === TI.power) {
        this.map.putTileAt(TI.used, t.x, t.y);
        const o = this.addItem('orb', x, y - 6);
        o.y = y + 6; this.tweens.add({ targets: o, y: y - 6, duration: 300 });
        sfx('bump');
        this.kickTile(t);
      } else if (t.index === TI.brick) {
        this.map.removeTileAt(t.x, t.y);
        sfx('break');
        this.burst(x, y + 8, Phaser.Display.Color.HexStringToColor(ART.themes[this.L.theme].brick).color, 14);
        this.cam.shake(60, 0.004);
        this.enemies.getChildren().forEach(e => { if (Math.abs(e.x - x) < 14 && Math.abs(e.body.bottom - y) < 4) this.killEnemy(e); });
      } else sfx('bump');
    }
    kickTile(t) {
      const img = this.add.rectangle(t.pixelX + T / 2, t.pixelY + T / 2, T, T, 0xffffff, 0.35).setDepth(6);
      this.tweens.add({ targets: img, y: img.y - 4, alpha: 0, duration: 140, yoyo: false, onComplete: () => img.destroy() });
      this.items.getChildren().forEach(it => { if (it.kind === 'gem' && Math.abs(it.x - (t.pixelX + 8)) < 10 && Math.abs(it.y - (t.pixelY - 8)) < 10) this.collect(it); });
    }

    collect(it) {
      if (!it.active || this.state !== 'play') return;
      if (it.kind === 'gem') { this.gems++; sfx('gem'); this.burst(it.x, it.y, 0x5af0dc, 6); }
      else if (it.kind === 'heart') { this.hearts = Math.min(5, this.hearts + 1); sfx('power'); this.burst(it.x, it.y, 0xff5c7a, 12); }
      else if (it.kind === 'orb') { this.powered = true; sfx('power'); this.burst(it.x, it.y, 0xffd04a, 18); this.pop(it.x, it.y - 10, 'FAÍSCA!  Ⓧ', '#ffd04a'); }
      it.destroy();
    }

    bounce(s) {
      const p = this.player;
      if (p.body.velocity.y < 0 || p.body.bottom > s.body.top + 8) return;
      p.body.setVelocityY(In.down('a') ? -470 : -400);
      p.body.setMaxVelocityY(480);
      this.time.delayedCall(900, () => { if (p.body) p.body.setMaxVelocityY(330); });
      s.setFrame(1); this.time.delayedCall(180, () => s.setFrame(0));
      sfx('spring');
    }

    touchEnemy(e) {
      if (!e.active || e.dying || this.state !== 'play') return;
      const p = this.player, b = p.body;
      const stompable = e.kind !== 'espinho';
      if (stompable && b.velocity.y > 0 && b.prev.y + b.height <= e.body.top + 7) {
        this.killEnemy(e);
        b.setVelocityY(In.down('a') ? -240 : -160);
        sfx('stomp');
      } else this.hurt(e.x);
    }
    killEnemy(e) {
      if (!e.active || e.dying) return;
      e.dying = true;
      const col = e.kind === 'espinho' ? 0xff5c7a : e.kind === 'morcego' ? 0xb46bff : 0x7cff6b;
      this.burst(e.x, e.y - 6, col, 12);
      if (e.body) { e.body.enable = false; }
      this.tweens.add({ targets: e, scaleY: 0.2, alpha: 0, duration: 220, onComplete: () => e.destroy() });
      if (e.kind === 'espinho') sfx('stomp');
    }

    hurt(fromX) {
      if (this.invuln > 0 || this.state !== 'play') return;
      XL.buzz(60);
      sfx('hurt');
      this.cam.shake(120, 0.006);
      if (this.powered) { this.powered = false; this.invuln = 1.5; this.knock(fromX); return; }
      this.hearts--;
      if (this.hearts <= 0) { this.die(); return; }
      this.invuln = 1.5;
      this.knock(fromX);
    }
    knock(fromX) {
      const b = this.player.body;
      b.setVelocityY(-150);
      b.setVelocityX(this.player.x < fromX ? -100 : 100);
    }
    die() {
      if (this.state !== 'play') return;
      this.state = 'dead'; this.stateT = 0; this.hearts = 0;
      sfx('hurt'); XL.buzz(120);
      const p = this.player;
      p.setFrame(4); p.setAlpha(1);
      p.body.checkCollision.none = true;
      p.setCollideWorldBounds(false);
      p.body.setVelocity(0, -260);
      p.body.setMaxVelocityY(600);
    }
    win() {
      if (this.state !== 'play') return;
      this.state = 'win'; this.stateT = 0;
      sfx('win'); XL.musicStop();
      this.burst(this.portal.x, this.portal.y - 16, 0xff5cc8, 30);
      this.player.setVisible(false);
    }

    // ---------------------------------------------------------------- inimigos e plataformas
    updateEnemies(dt) {
      const camR = this.cam.scrollX + W + 48;
      for (const e of this.enemies.getChildren()) {
        if (e.dying) continue;
        if (!e.active2) { if (e.x < camR) { e.active2 = true; e.body.moves = true; e.body.setAllowGravity(true); } else continue; }
        const b = e.body;
        if (b.blocked.left) e.dir = 1; else if (b.blocked.right) e.dir = -1;
        if (b.blocked.down) {
          const ax = e.dir > 0 ? b.right + 2 : b.left - 2;
          const below = this.layer.getTileAtWorldXY(ax, b.bottom + 2);
          const plat = this.movers.getChildren().some(m => ax > m.body.left && ax < m.body.right && Math.abs(m.body.top - b.bottom) < 4);
          if ((!below || !below.collides) && !plat) e.dir = -e.dir;
        }
        b.setVelocityX(e.dir * (e.kind === 'espinho' ? 22 : 30));
        e.setFlipX(e.dir > 0);
        e.anim += dt * 4; e.setFrame(Math.floor(e.anim) % 2);
        if (e.y > MAP_H * T + 40) e.destroy();
      }
      for (const e of this.flyers.getChildren()) {
        if (e.dying) continue;
        if (!e.active2) { if (e.x < camR) e.active2 = true; else continue; }
        e.t += dt;
        e.x = e.home.x + Math.sin(e.t * 0.9) * 40;
        e.y = e.home.y + Math.sin(e.t * 3) * 10;
        e.anim += dt * 8; e.setFrame(Math.floor(e.anim) % 2);
        e.setFlipX(Math.cos(e.t * 0.9) > 0);
      }
    }

    updatePlatforms(dt) {
      for (const p of this.fallers.getChildren()) {
        if (p.t > 0) {
          p.t -= dt; p.x = p.home.x + (Math.random() - 0.5) * 2;
          if (p.t <= 0) { p.t = 0; p.body.setAllowGravity(true); p.body.immovable = false; p.x = p.home.x; p.falling = true; p.timer = 3; }
        } else if (p.falling) {
          p.body.velocity.y = Math.min(p.body.velocity.y + 600 * dt, 300);
          p.timer -= dt;
          if (p.timer <= 0) {
            p.falling = false; p.t = -1; p.body.setAllowGravity(false); p.body.immovable = true;
            p.body.reset(p.home.x, p.home.y); p.setAlpha(0); this.tweens.add({ targets: p, alpha: 1, duration: 300 });
          }
        }
      }
      for (const m of this.movers.getChildren()) {
        if (m.x > m.home + 48) m.dir = -1; else if (m.x < m.home - 48) m.dir = 1;
        m.body.setVelocityX(m.dir * 40);
      }
    }

    updateStals(dt) {
      const p = this.player;
      for (const s of this.stals) {
        if (!s.active) continue;
        if (s.state === 0 && Math.abs(p.x - s.x) < 34 && p.y > s.y) { s.state = 1; s.t = 0.45; sfx('crumble'); }
        else if (s.state === 1) {
          s.t -= dt; s.x += Math.sin(s.t * 80) * 0.6;
          if (s.t <= 0) { s.state = 2; s.body.setAllowGravity(true); }
        } else if (s.state === 2) {
          const t = this.layer.getTileAtWorldXY(s.x, s.y + 12);
          if (t && t.collides) { this.burst(s.x, s.y + 10, 0xa58bff, 12); sfx('break'); s.destroy(); continue; }
          if (s.y > MAP_H * T) { s.destroy(); continue; }
        }
        if (s.active && s.state >= 1 && this.physics.overlap(p, s)) this.hurt(s.x);
      }
    }

    updateSparks(dt) {
      for (const s of this.sparks.getChildren()) {
        s.life -= dt;
        s.setFrame(Math.floor(s.life * 20) % 2);
        const t = this.layer.getTileAtWorldXY(s.x + Math.sign(s.body.velocity.x) * 4, s.y);
        if (s.life <= 0 || (t && t.collides && t.index !== TI.oneway)) { this.burst(s.x, s.y, 0xffd04a, 5); s.destroy(); continue; }
        if (this.boss && !this.bossDead && this.boss.active && this.physics.overlap(s, this.boss)) { this.hitBoss(1); s.destroy(); }
      }
    }

    checkFlags() {
      const p = this.player;
      for (const f of this.flags) {
        if (!f.on && Math.abs(p.x - f.x) < 10 && Math.abs(p.y - f.y) < 20) {
          f.on = true; f.f.setFrame(1); sfx('flag');
          this.cp = { x: f.x, y: f.y };
          this.burst(f.x, f.y - 24, 0x7cff6b, 10);
        }
      }
    }

    updateCamera(dt) {
      const p = this.player;
      // arena do chefe
      if (this.arenaX >= 0 && !this.arena && p.x > (this.arenaX + 3) * T) this.startArena();
      const target = p.x - W * 0.4;
      let sx = this.cam.scrollX + (target - this.cam.scrollX) * Math.min(1, 10 * dt);
      sx = XL.clamp(sx, this.camMin, Math.max(this.camMin, this.camMax - W));
      this.cam.scrollX = Math.round(sx);
      this.far.tilePositionX = this.cam.scrollX * 0.15;
      this.near.tilePositionX = this.cam.scrollX * 0.4;
    }

    // ---------------------------------------------------------------- chefe
    startArena() {
      this.arena = true;
      const ax = this.arenaX;
      for (let y = 0; y < 12; y++) if (!this.layer.getTileAt(ax, y) && (this.L.theme === 'caverna' ? y > 1 : true)) this.map.putTileAt(TI.ground, ax, y);
      this.camMin = ax * T;
      this.cam.setBounds(ax * T, 0, (this.mapW - ax) * T, MAP_H * T);
      this.cam.shake(200, 0.006); sfx('quake');
      XL.music(SONGS.chefe);
      const bp = this.bossPos;
      if (this.L.boss === 1) {
        const b = this.boss = this.physics.add.sprite(bp.x, bp.y, 'besouro', 0).setOrigin(0.5, 1).setDepth(8).setScale(1.5);
        b.body.setSize(28, 17).setOffset(2, 1);
        b.kind = 1; b.hp = b.maxHp = 6; b.dir = -1; b.t = 2.5; b.inv = 0; b.anim = 0; b.mode = 'walk';
        this.physics.add.collider(b, this.layer, () => {
          if (b.mode === 'jump' && b.body.blocked.down) { b.mode = 'walk'; this.quake(); }
        });
        this.banner('Besouro de Quartzo');
      } else {
        const b = this.boss = this.physics.add.sprite(bp.x, bp.y - 40, 'nucleo', 0).setDepth(8).setScale(1.25);
        b.body.setAllowGravity(false); b.body.setSize(26, 22).setOffset(3, 2);
        b.kind = 2; b.hp = b.maxHp = 8; b.t = 0; b.inv = 0; b.cycle = 0; b.mode = 'float'; b.modeT = 2; b.baseY = 3.5 * T; b.anim = 0;
        this.banner('Núcleo da Tempestade');
      }
      this.physics.add.overlap(this.player, this.boss, () => this.touchBoss());
    }

    quake() {
      sfx('quake'); this.cam.shake(250, 0.01);
      const ax = this.arenaX * T + 24, bx = this.mapW * T - 24;
      for (let i = 0; i < 3; i++) {
        const x = ax + Math.random() * (bx - ax);
        const warn = this.add.rectangle(x, 2 * T + 2, 10, 3, 0xa58bff, 0.8);
        this.tweens.add({ targets: warn, alpha: 0.2, duration: 120, yoyo: true, repeat: 2 });
        this.time.delayedCall(700 + i * 120, () => {
          warn.destroy();
          if (this.state !== 'play') return;
          const r = this.hazards.create(x, 2 * T + 6, 'rock', 0);
          r.body.setAllowGravity(true); r.body.setSize(9, 9).setOffset(1.5, 0.5); r.rock = true;
        });
      }
    }

    touchBoss() {
      const b = this.boss, p = this.player;
      if (!b || this.bossDead || this.state !== 'play') return;
      const pb = p.body;
      const fromAbove = pb.velocity.y > 0 && pb.prev.y + pb.height <= b.body.top + 8;
      if (fromAbove && b.inv <= 0 && (b.kind === 1 || b.mode === 'low')) {
        this.hitBoss(1);
        pb.setVelocityY(-260);
        sfx('stomp');
      } else if (b.inv <= 0 || !fromAbove) this.hurt(b.x);
    }

    hitBoss(n) {
      const b = this.boss;
      if (!b || b.inv > 0 || this.bossDead) return;
      b.hp -= n; b.inv = 0.9;
      sfx('bossHit'); this.cam.shake(100, 0.006);
      this.burst(b.x, b.y - 12, 0xffffff, 14);
      if (b.hp <= 0) this.bossDefeated();
    }

    bossDefeated() {
      const b = this.boss;
      this.bossDead = true;
      XL.musicStop(); sfx('win');
      b.body.enable = false;
      for (let i = 0; i < 6; i++) this.time.delayedCall(i * 160, () => { this.burst(b.x + (Math.random() - 0.5) * 30, b.y - 10 - Math.random() * 20, [0xff5cc8, 0x5af0dc, 0xffd04a][i % 3], 16); sfx('break'); });
      this.tweens.add({ targets: b, alpha: 0, duration: 1000, delay: 400, onComplete: () => b.destroy() });
      this.hazards.clear(true, true);
      if (this.aimLine) { this.aimLine.destroy(); this.aimLine = null; }
      this.time.delayedCall(1200, () => { this.makePortal(); this.burst(this.portalPos.x, this.portalPos.y - 16, 0xff5cc8, 24); });
    }

    updateBoss(dt) {
      for (const h of this.hazards.getChildren()) {
        if (h.rock) {
          const t = this.layer.getTileAtWorldXY(h.x, h.y + 6);
          if (t && t.collides) { this.burst(h.x, h.y, 0xa58bff, 8); h.destroy(); }
        } else if (h.life !== undefined) { h.life -= dt; if (h.life <= 0) h.destroy(); }
      }
      const b = this.boss;
      if (!b || this.bossDead || !b.active) return;
      if (b.inv > 0) { b.inv -= dt; b.setAlpha(Math.floor(b.inv * 16) % 2 ? 0.4 : 1); } else b.setAlpha(1);
      const p = this.player;
      b.anim += dt * (b.kind === 1 ? 6 : 4);
      b.setFrame(Math.floor(b.anim) % 2);
      if (b.kind === 1) {
        const fast = b.hp <= 3;
        if (b.mode === 'walk') {
          if (b.body.blocked.left) b.dir = 1; else if (b.body.blocked.right) b.dir = -1;
          b.body.setVelocityX(b.dir * (fast ? 75 : 50));
          b.setFlipX(b.dir > 0);
          b.t -= dt;
          if (b.t <= 0 && b.body.blocked.down) {
            b.mode = 'jump'; b.t = fast ? 2.6 : 3.6;
            b.dir = p.x > b.x ? 1 : -1;
            b.body.setVelocity(b.dir * 70, -330);
          }
        }
      } else {
        const fast = b.hp <= 4;
        b.t += dt; b.modeT -= dt;
        const ax = this.arenaX * T + 40, bx = this.mapW * T - 40;
        const cx = (ax + bx) / 2, rx = (bx - ax) / 2;
        if (b.mode === 'float') {
          b.x = cx + Math.sin(b.t * (fast ? 0.9 : 0.6)) * rx;
          b.y += (b.baseY + Math.sin(b.t * 3) * 6 - b.y) * Math.min(1, 4 * dt);
          if (b.modeT <= 0) {
            b.cycle++;
            if (b.cycle % 3 === 0) { b.mode = 'down'; b.modeT = 0.8; }
            else { b.mode = 'aim'; b.modeT = fast ? 0.55 : 0.75; b.aimX = p.x; this.aimLine = this.add.rectangle(b.aimX, H / 2, 2, H, 0xff5c7a, 0.6).setDepth(4); }
          }
        } else if (b.mode === 'aim') {
          if (this.aimLine) this.aimLine.setAlpha(0.3 + Math.random() * 0.5);
          if (b.modeT <= 0) {
            if (this.aimLine) { this.aimLine.destroy(); this.aimLine = null; }
            const z = this.hazards.create(b.aimX, H / 2, 'bolt'); z.body.setSize(8, H); z.life = 0.28;
            sfx('bolt'); this.cam.flash(80, 255, 255, 200);
            b.mode = 'float'; b.modeT = fast ? 1.2 : 1.8;
          }
        } else if (b.mode === 'down') {
          b.y += (H - 3.6 * T - b.y) * Math.min(1, 5 * dt);
          if (b.modeT <= 0) {
            b.mode = 'low'; b.modeT = 1.6;
            if (fast) { const e = this.addWalker('gosma', b.x, H - 2 * T); e.active2 = true; e.body.moves = true; e.body.setAllowGravity(true); e.dir = p.x > b.x ? 1 : -1; }
          }
        } else if (b.mode === 'low') {
          b.x += Math.sign(p.x - b.x) * 20 * dt;
          if (b.modeT <= 0) { b.mode = 'float'; b.modeT = 2; b.t = Math.asin(XL.clamp((b.x - cx) / rx, -1, 1)) / (fast ? 0.9 : 0.6); }
        }
      }
    }

    // ---------------------------------------------------------------- menus
    openPause() {
      this.paused = true;
      this.physics.pause(); this.tweens.pauseAll(); this.time.paused = true;
      XL.playing(false);
      this.menu = new XL.Menu(this, {
        title: 'Pausa', accent: '#5af0dc',
        items: [
          { label: 'Continuar', action: () => this.resume() },
          { label: 'Reiniciar fase', action: () => this.scene.restart({ lv: this.lv }) },
          { label: 'Escolher fase', action: () => this.scene.start('title', { levels: true }) },
          { label: 'Música: ' + (XL.musicOn ? 'ligada' : 'desligada'), action: () => { toggleMusic(); this.menu = null; this.openPause(); } },
          { label: 'Sair do jogo', action: () => XL.exit() }
        ],
        sfx, onBack: () => this.resume()
      });
    }
    resume() {
      this.menu = null; this.paused = false;
      this.physics.resume(); this.tweens.resumeAll(); this.time.paused = false;
      XL.playing(true);
    }

    levelDone() {
      XL.playing(false);
      const ms = Math.round(this.elapsed * 1000);
      const prev = S.best[this.lv];
      const newRec = !prev || ms < prev.t;
      S.best[this.lv] = { t: newRec ? ms : prev.t, g: Math.max(this.gems, prev ? prev.g : 0) };
      const last = this.lv === LV.length - 1;
      if (!last && this.lv + 1 > S.unlocked) S.unlocked = this.lv + 1;
      persist();
      const items = [];
      if (!last) items.push({ label: 'Próxima fase', action: () => this.scene.restart({ lv: this.lv + 1 }) });
      items.push({ label: 'Jogar de novo', action: () => this.scene.restart({ lv: this.lv }) });
      items.push({ label: 'Escolher fase', action: () => this.scene.start('title', { levels: true }) });
      items.push({ label: 'Sair do jogo', action: () => XL.exit() });
      this.menu = new XL.Menu(this, {
        title: last ? 'Você zerou o Salto Neon!' : 'Fase concluída!', accent: '#ff5cc8', items,
        message: 'Tempo ' + XL.fmtTime(ms) + (newRec ? '  ·  novo recorde!' : '  ·  recorde ' + XL.fmtTime(prev.t)) +
          '\nGemas ' + this.gems + ' de ' + this.totalGems,
        sfx, onBack: () => this.scene.start('title', { levels: true })
      });
    }
  }

  // ---------------------------------------------------------------- início
  window.SALTO_GAME = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: W, height: H,
    backgroundColor: '#000000',
    pixelArt: true,
    roundPixels: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: 'arcade', arcade: { gravity: { y: 600 }, tileBias: 20, fps: 60 } },
    input: { gamepad: false },
    audio: { noAudio: true },
    scene: [Title, Play]
  });
})();
