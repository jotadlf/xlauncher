/* Vigília Rubra — ação com exploração em 2D, original, feito com Phaser 4. */
(function () {
  'use strict';
  const T = 16;
  const LV = window.VIGILIA_LEVELS, ART = window.VIGILIA_ART, In = XL.input;
  const SIZE = XL.size(15 * T);
  const W = SIZE.w, H = SIZE.h;
  const TI = { stone: 0, top: 1, crack: 2, ledge: 3, spikes: 4 };

  // física do Kael
  const G = 900, JUMP = 320, JUMP2 = 260, CUT = 120, WALK = 85, TERM = 400;

  // ---------------------------------------------------------------- save
  const S = Object.assign({ unlocked: 0, done: {}, frag: {}, best: {}, ab: {}, music: true }, XL.load('vigilia'));
  S.unlocked = Math.min(S.unlocked | 0, LV.length - 1);
  XL.musicOn = S.music !== false;
  const persist = () => XL.store('vigilia', S);
  const maxHp = () => 8 + 2 * Object.keys(S.frag).length + (S.ab.ferro ? 4 : 0);
  const RELICS = {
    1: { key: 'longa', name: 'Corrente Longa', text: 'Sua corrente alcança mais longe.' },
    2: { key: 'duplo', name: 'Pulo Duplo', text: 'Aperte Ⓐ de novo no ar. Volte às fases 1 e 2: há segredos no alto.' },
    3: { key: 'rubra', name: 'Corrente Rubra', text: 'A corrente agora causa dano dobrado.' },
    4: { key: 'ferro', name: 'Coração de Ferro', text: 'Sua vida máxima aumentou.' }
  };

  // ---------------------------------------------------------------- som
  const SFX = {
    jump: { w: 'triangle', f: [220, 440], t: 0.1, v: 0.2 },
    jump2: { w: 'triangle', f: [330, 700], t: 0.12, v: 0.2 },
    whip: { w: 'noise', f: [3000, 600], t: 0.14, v: 0.22 },
    hit: { w: 'square', f: [300, 120], t: 0.08, v: 0.15 },
    kill: { w: 'noise', f: [1200, 200], t: 0.25, v: 0.3 },
    hurt: { w: 'sawtooth', f: [300, 70], t: 0.3, v: 0.18 },
    crystal: { w: 'square', f: [1320, 0], a: [0, 5], t: 0.08, v: 0.08 },
    heart: { w: 'square', f: [660, 0], a: [0, 4, 7, 12], t: 0.3, v: 0.1 },
    sub: { w: 'sawtooth', f: [800, 300], t: 0.1, v: 0.1 },
    fire: { w: 'noise', f: [600, 150], t: 0.4, v: 0.25 },
    break: { w: 'noise', f: [900, 120], t: 0.3, v: 0.35 },
    lamp: { w: 'noise', f: [4000, 1500], t: 0.1, v: 0.15 },
    altar: { w: 'sine', f: [440, 0], a: [0, 7, 12, 19], t: 0.6, v: 0.15 },
    relic: { w: 'square', f: [392, 0], a: [0, 4, 7, 12, 16, 19, 24, 28], t: 1.1, v: 0.1 },
    door: { w: 'triangle', f: [110, 60], t: 0.5, v: 0.3 },
    bossHit: { w: 'square', f: [160, 50], t: 0.2, v: 0.22 },
    roar: { w: 'sawtooth', f: [120, 40], t: 0.7, v: 0.25 },
    shot: { w: 'square', f: [500, 200], t: 0.1, v: 0.08 },
    quake: { w: 'noise', f: [140, 40], t: 0.6, v: 0.4 },
    move: { w: 'square', f: [440, 440], t: 0.04, v: 0.06 },
    ok: { w: 'square', f: [660, 990], t: 0.07, v: 0.08 },
    no: { w: 'square', f: [180, 120], t: 0.1, v: 0.1 }
  };
  const sfx = n => XL.sfx(SFX[n]);
  const SONGS = {
    titulo: { bpm: 84, voices: [
      { w: 'triangle', v: 0.13, n: 'D4 - - F4 - E4 D4 - C#4 - - - A3 - - - D4 - - F4 - A4 G4 - F4 - E4 - D4 - - -' },
      { w: 'sawtooth', v: 0.025, n: 'D2 - - - - - - - A1 - - - - - - - Bb1 - - - - - - - A1 - - - - - - -' }
    ] },
    fase: { bpm: 132, voices: [
      { w: 'square', v: 0.04, n: 'D5 . A4 . D5 E5 F5 . E5 . D5 . C#5 . A4 . D5 . A4 . D5 E5 F5 . G5 . F5 E5 F5 - - . Bb4 . F4 . Bb4 C5 D5 . C5 . Bb4 . A4 . F4 . G4 . A4 . Bb4 . C5 . A4 - - - - - . .' },
      { w: 'triangle', v: 0.13, n: 'D2 . D3 . D2 . D3 . A1 . A2 . A1 . A2 . D2 . D3 . D2 . D3 . F2 . F3 . A2 . A3 . Bb1 . Bb2 . Bb1 . Bb2 . F2 . F3 . F2 . F3 . G2 . G3 . A2 . A3 . A1 . A2 . A1 . A2 .' }
    ] },
    escuro: { bpm: 104, voices: [
      { w: 'triangle', v: 0.12, n: 'E4 . G4 . B4 - A4 . G4 . F#4 . E4 - - . C4 . E4 . G4 - F#4 . E4 . D#4 . E4 - - - ' },
      { w: 'square', v: 0.03, n: 'E2 - E2 - E2 - E2 - C2 - C2 - B1 - B1 -' }
    ] },
    chefe: { bpm: 160, voices: [
      { w: 'sawtooth', v: 0.035, n: 'A4 A4 C5 A4 D5 A4 E5 D5 C5 C5 E5 C5 F5 E5 D5 C5 B4 B4 D5 B4 E5 D5 C5 B4 G#4 . B4 . E5 . G#5 .' },
      { w: 'triangle', v: 0.14, n: 'A1 A2 A1 A2 A1 A2 A1 A2 F1 F2 F1 F2 F1 F2 F1 F2 G1 G2 G1 G2 G1 G2 G1 G2 E1 E2 E1 E2 E1 E2 E1 E2' }
    ] }
  };

  // ---------------------------------------------------------------- texturas
  function makeTextures(scene) {
    if (scene.textures.exists('kael')) return;
    XL.sheet(scene, 'kael', ART.kael, ART.kaelPal);
    XL.sheet(scene, 'andarilho', ART.andarilho, ART.andarilhoPal);
    XL.sheet(scene, 'morcego', ART.morcego, ART.morcegoPal);
    XL.sheet(scene, 'cavaleiro', ART.cavaleiro, ART.cavaleiroPal);
    XL.sheet(scene, 'sentinela', ART.sentinela, ART.sentinelaPal);
    XL.sheet(scene, 'espectro', ART.espectro, ART.espectroPal);
    XL.sheet(scene, 'cristal', ART.cristal, ART.cristalPal);
    XL.sheet(scene, 'coracao', ART.coracao, ART.coracaoPal);
    XL.sheet(scene, 'fragmento', ART.fragmento, ART.fragmentoPal);
    XL.sheet(scene, 'adaga', ART.adaga, ART.adagaPal);
    XL.sheet(scene, 'runa', ART.runa, ART.runaPal);
    XL.sheet(scene, 'flecha', ART.flecha, ART.flechaPal);
    XL.sheet(scene, 'lamparina', ART.lamparina, ART.lamparinaPal);
    XL.paint(scene, 'px', 2, 2, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 2, 2); });
    const R = (c, x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    XL.paint(scene, 'altar', 16, 20, c => {
      R(c, 2, 14, 12, 6, '#5a5a6a'); R(c, 4, 8, 8, 6, '#6a6a7a'); R(c, 3, 7, 10, 2, '#8a8a9a');
      R(c, 7, 2, 2, 6, '#d8203c'); R(c, 6, 0, 4, 3, '#ff8a2a');
    });
    XL.paint(scene, 'altarOn', 16, 20, c => {
      R(c, 2, 14, 12, 6, '#5a5a6a'); R(c, 4, 8, 8, 6, '#6a6a7a'); R(c, 3, 7, 10, 2, '#c9a24a');
      R(c, 7, 2, 2, 6, '#ffd04a'); R(c, 5, 0, 6, 3, '#ffffff');
    });
    XL.paint(scene, 'porta', 24, 32, c => {
      R(c, 0, 0, 24, 32, '#2a1a10'); R(c, 2, 2, 20, 30, '#5a3a20');
      for (let x = 4; x < 22; x += 5) R(c, x, 3, 1, 29, '#3a2410');
      R(c, 2, 10, 20, 2, '#2a2a30'); R(c, 2, 22, 20, 2, '#2a2a30'); R(c, 17, 16, 3, 3, '#c9a24a');
    });
    XL.paint(scene, 'portaAberta', 24, 32, c => {
      R(c, 0, 0, 24, 32, '#2a1a10'); R(c, 2, 2, 20, 30, '#ffe0a0'); R(c, 4, 4, 16, 28, '#ffffff');
    });
    XL.paint(scene, 'chama', 10, 16, c => {
      R(c, 3, 0, 4, 4, '#ffd04a'); R(c, 2, 4, 6, 6, '#ff8a2a'); R(c, 1, 9, 8, 7, '#d8203c'); R(c, 3, 6, 4, 8, '#ffd04a'); R(c, 4, 10, 2, 5, '#ffffff');
    });
    XL.paint(scene, 'orbe', 10, 10, c => {
      c.fillStyle = '#5ab8ff'; c.beginPath(); c.arc(5, 5, 5, 0, 7); c.fill();
      c.fillStyle = '#d0f0ff'; c.beginPath(); c.arc(4, 4, 2, 0, 7); c.fill();
    });
    XL.paint(scene, 'pagina', 10, 8, c => { R(c, 0, 0, 10, 8, '#e8dcc0'); R(c, 1, 2, 7, 1, '#8a6a4a'); R(c, 1, 4, 6, 1, '#8a6a4a'); R(c, 0, 0, 10, 1, '#c9b890'); });
    XL.paint(scene, 'pedra', 10, 10, c => { R(c, 1, 1, 8, 8, '#6a5e70'); R(c, 0, 3, 10, 4, '#6a5e70'); R(c, 2, 2, 3, 2, '#9a8ea0'); R(c, 5, 6, 4, 3, '#3a3248'); });
    XL.paint(scene, 'onda', 14, 10, c => { c.fillStyle = '#d8203c'; c.beginPath(); c.moveTo(0, 10); c.quadraticCurveTo(7, -6, 14, 10); c.fill(); c.fillStyle = '#ff8a6a'; c.fillRect(5, 4, 4, 6); });

    // ---- chefes
    XL.paint(scene, 'gargula', 44, 34, c => {
      const st = '#6a5e70', dk = '#3a3248', lt = '#9a8ea0';
      // asas
      c.fillStyle = dk; c.beginPath(); c.moveTo(22, 12); c.lineTo(0, 2); c.lineTo(4, 14); c.lineTo(0, 22); c.lineTo(14, 20); c.fill();
      c.beginPath(); c.moveTo(22, 12); c.lineTo(44, 2); c.lineTo(40, 14); c.lineTo(44, 22); c.lineTo(30, 20); c.fill();
      // corpo
      R(c, 15, 10, 14, 16, st); R(c, 13, 14, 18, 10, st); R(c, 17, 11, 3, 10, lt);
      // cabeça
      R(c, 16, 2, 12, 10, st); R(c, 15, 0, 3, 4, lt); R(c, 26, 0, 3, 4, lt);
      R(c, 18, 5, 3, 2, '#ff3b3b'); R(c, 23, 5, 3, 2, '#ff3b3b'); R(c, 19, 9, 6, 1, dk);
      // pernas e garras
      R(c, 15, 26, 5, 6, dk); R(c, 24, 26, 5, 6, dk); R(c, 13, 31, 8, 3, lt); R(c, 23, 31, 8, 3, lt);
    });
    XL.paint(scene, 'sacerdote', 26, 42, c => {
      R(c, 7, 2, 12, 12, '#1e3a4a'); R(c, 5, 6, 16, 8, '#1e3a4a');
      R(c, 9, 7, 8, 6, '#0a1418'); R(c, 10, 9, 2, 2, '#5af0dc'); R(c, 14, 9, 2, 2, '#5af0dc');
      c.fillStyle = '#2a5060'; c.beginPath(); c.moveTo(13, 12); c.lineTo(1, 42); c.lineTo(25, 42); c.fill();
      R(c, 11, 14, 4, 26, '#3a7080'); R(c, 6, 20, 14, 2, '#c9a24a');
      for (let x = 2; x < 24; x += 4) R(c, x, 39, 2, 3, '#1e3a4a');
      R(c, 22, 4, 2, 38, '#8a6a4a'); c.fillStyle = '#5ab8ff'; c.beginPath(); c.arc(23, 4, 3, 0, 7); c.fill();
    });
    XL.paint(scene, 'grimorio', 36, 28, c => {
      R(c, 0, 4, 36, 22, '#5a1a1a'); R(c, 2, 6, 15, 18, '#e8dcc0'); R(c, 19, 6, 15, 18, '#e8dcc0'); R(c, 17, 4, 2, 22, '#2a0a0a');
      for (let y = 9; y < 22; y += 3) { R(c, 4, y, 11, 1, '#8a6a4a'); R(c, 21, y, 11, 1, '#8a6a4a'); }
      c.fillStyle = '#ffd04a'; c.beginPath(); c.ellipse(18, 15, 7, 5, 0, 0, 7); c.fill();
      c.fillStyle = '#d8203c'; c.beginPath(); c.arc(18, 15, 3, 0, 7); c.fill();
      R(c, 17, 14, 2, 2, '#000');
      for (let x = 2; x < 34; x += 6) R(c, x, 0, 2, 4, '#5a1a1a');
    });
    XL.paint(scene, 'vermeCabeca', 28, 28, c => {
      c.fillStyle = '#7a5a4a'; c.beginPath(); c.arc(14, 14, 13, 0, 7); c.fill();
      c.fillStyle = '#4a3428'; c.beginPath(); c.arc(14, 18, 9, 0, 7); c.fill();
      R(c, 5, 8, 4, 3, '#ffd04a'); R(c, 19, 8, 4, 3, '#ffd04a');
      for (let i = 0; i < 6; i++) R(c, 7 + i * 3, 16, 2, 4, '#e8e0d0');
    });
    XL.paint(scene, 'vermeSeg', 22, 22, c => {
      c.fillStyle = '#6a4a3a'; c.beginPath(); c.arc(11, 11, 10, 0, 7); c.fill();
      c.fillStyle = '#8a6a5a'; c.fillRect(3, 9, 16, 3);
    });
    XL.paint(scene, 'arauto', 30, 44, c => {
      R(c, 9, 2, 12, 12, '#5a1020'); R(c, 8, 0, 3, 5, '#c9a24a'); R(c, 19, 0, 3, 5, '#c9a24a');
      R(c, 11, 7, 8, 3, '#000'); R(c, 12, 8, 2, 1, '#ff3b3b'); R(c, 16, 8, 2, 1, '#ff3b3b');
      R(c, 6, 14, 18, 16, '#8a1a2a'); R(c, 4, 14, 4, 6, '#c9a24a'); R(c, 22, 14, 4, 6, '#c9a24a'); R(c, 13, 16, 4, 12, '#c9a24a');
      c.fillStyle = '#d8203c'; c.beginPath(); c.moveTo(6, 16); c.lineTo(0, 44); c.lineTo(10, 40); c.fill();
      R(c, 8, 30, 5, 12, '#3a0a14'); R(c, 17, 30, 5, 12, '#3a0a14'); R(c, 7, 41, 7, 3, '#c9a24a'); R(c, 16, 41, 7, 3, '#c9a24a');
      R(c, 25, 6, 2, 30, '#e8e8f0'); R(c, 23, 26, 6, 2, '#c9a24a');
    });
  }

  function makeTiles(scene, theme) {
    const th = ART.themes[theme];
    const key = 'vtiles_' + theme;
    if (scene.textures.exists(key)) return key;
    XL.paint(scene, key, T * 5, T, c => {
      const R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
      // 0 pedra
      R(0, 0, T, T, th.stone); R(0, 7, T, 1, th.stoneDark); R(0, 15, T, 1, th.stoneDark); R(7, 0, 1, 7, th.stoneDark); R(3, 8, 1, 7, th.stoneDark); R(12, 8, 1, 7, th.stoneDark);
      R(1, 1, 3, 1, th.top);
      // 1 pedra com topo
      let o = T;
      R(o, 0, T, T, th.stone); R(o, 0, T, 3, th.top); R(o, 3, T, 1, th.stoneDark); R(o, 10, T, 1, th.stoneDark); R(o + 6, 4, 1, 6, th.stoneDark); R(o + 11, 11, 1, 5, th.stoneDark);
      // 2 rachada
      o = T * 2;
      R(o, 0, T, T, th.stone); R(o, 7, T, 1, th.stoneDark);
      c.strokeStyle = '#0a0608'; c.lineWidth = 1; c.beginPath(); c.moveTo(o + 3, 1); c.lineTo(o + 7, 6); c.lineTo(o + 5, 10); c.lineTo(o + 10, 15); c.moveTo(o + 7, 6); c.lineTo(o + 13, 4); c.stroke();
      // 3 plataforma
      o = T * 3;
      R(o, 0, T, 4, '#5a3a20'); R(o, 0, T, 1, '#8a6a4a'); R(o + 2, 4, 2, 5, '#3a2410'); R(o + 12, 4, 2, 5, '#3a2410');
      // 4 espinhos
      o = T * 4;
      for (let k = 0; k < 4; k++) for (let y = 0; y < 9; y++) { const w = Math.max(1, Math.round((y + 1) / 2)); R(o + k * 4 + 2 - Math.floor(w / 2), 7 + y, w, 1, y < 2 ? '#ffffff' : '#a8a0b0'); }
    });
    return key;
  }

  function makeBackground(scene, theme) {
    const th = ART.themes[theme];
    if (scene.textures.exists('vnear_' + theme)) return;
    XL.paint(scene, 'vsky_' + theme, 4, H, c => {
      const gr = c.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, th.sky[0]); gr.addColorStop(0.55, th.sky[1]); gr.addColorStop(1, th.sky[2]);
      c.fillStyle = gr; c.fillRect(0, 0, 4, H);
    });
    const BW = 512;
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    if (!scene.textures.exists('vmoon')) XL.paint(scene, 'vmoon', 48, 48, c => {
      c.fillStyle = '#f0e0c0'; c.beginPath(); c.arc(24, 24, 22, 0, 7); c.fill();
      c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(35, 18, 20, 0, 7); c.fill(); c.globalCompositeOperation = 'source-over';
    });
    XL.paint(scene, 'vfar_' + theme, BW, H, c => {
      if (th.moon) for (let i = 0; i < 50; i++) { c.fillStyle = '#c0a0c0'; c.fillRect(Math.floor(rnd() * BW), Math.floor(rnd() * H * 0.5), 1, 1); }
      c.fillStyle = th.far;
      if (th.sil === 'castle' || th.sil === 'peaks') {
        c.beginPath(); c.moveTo(0, H);
        for (let x = 0; x <= BW; x += 32) c.lineTo(x, H - 60 - rnd() * 70);
        c.lineTo(BW, H); c.fill();
        if (th.sil === 'castle') for (let x = 30; x < BW; x += 140) { c.fillRect(x, H - 160, 18, 160); c.beginPath(); c.moveTo(x - 3, H - 160); c.lineTo(x + 9, H - 185); c.lineTo(x + 21, H - 160); c.fill(); }
      } else if (th.sil === 'arches') {
        for (let x = 0; x < BW; x += 64) { c.fillRect(x, 0, 14, H); c.beginPath(); c.arc(x + 39, 70, 25, Math.PI, 0); c.lineTo(x + 64, 0); c.lineTo(x + 14, 0); c.fill(); }
      } else if (th.sil === 'shelves') {
        for (let x = 0; x < BW; x += 48) {
          c.fillRect(x, 0, 6, H);
          for (let y = 20; y < H; y += 26) { c.fillRect(x, y, 48, 3); for (let b = x + 8; b < x + 44; b += 4) { c.fillStyle = ['#3a1a14', '#1a2a3a', '#2a3a1a', '#3a2a10'][Math.floor(rnd() * 4)]; c.fillRect(b, y - 12 - Math.floor(rnd() * 5), 3, 12 + Math.floor(rnd() * 5)); } c.fillStyle = th.far; }
        }
      } else if (th.sil === 'beams') {
        for (let x = 0; x < BW; x += 90) { c.fillRect(x, 0, 8, H); c.fillRect(x - 20, 30, 48, 6); c.beginPath(); c.moveTo(x, 36); c.lineTo(x - 18, 36); c.lineTo(x, 60); c.fill(); }
      }
    });
    XL.paint(scene, 'vnear_' + theme, BW, H, c => {
      c.fillStyle = th.near;
      if (th.sil === 'castle') {
        for (let x = 0; x < BW; x += 8) c.fillRect(x, H - 40 - (x % 16 === 0 ? 6 : 0), 8, 46);
      } else if (th.sil === 'peaks') {
        c.beginPath(); c.moveTo(0, H);
        for (let x = 0; x <= BW; x += 64) { c.lineTo(x + 32, H - 70 - rnd() * 40); c.lineTo(x + 64, H - 20); }
        c.lineTo(BW, H); c.fill();
      } else {
        for (let x = 20; x < BW; x += 100) { c.fillRect(x, 0, 4, 40 + rnd() * 60); c.fillStyle = '#ffb040'; c.fillRect(x - 2, 40, 8, 4); c.fillStyle = th.near; }
      }
    });
  }

  function songFor(L) { return L.theme === 'muralha' || L.theme === 'cume' ? SONGS.fase : SONGS.escuro; }
  function toggleMusic() { XL.musicOn = !XL.musicOn; S.music = XL.musicOn; persist(); }

  // ---------------------------------------------------------------- título
  class Title extends Phaser.Scene {
    constructor() { super('title'); }
    create(data) {
      makeTextures(this);
      makeBackground(this, 'muralha');
      this.add.image(0, 0, 'vsky_muralha').setOrigin(0).setDisplaySize(W, H);
      this.add.image(W * 0.72, 46, 'vmoon');
      this.far = this.add.tileSprite(0, 0, W, H, 'vfar_muralha').setOrigin(0);
      this.near = this.add.tileSprite(0, 0, W, H, 'vnear_muralha').setOrigin(0);
      const t1 = XL.text(this, W / 2, 30, 'VIGÍLIA', 30, '#e8dcc0').setOrigin(0.5);
      const t2 = XL.text(this, W / 2, 58, 'RUBRA', 30, '#ff3b5c').setOrigin(0.5);
      t2.setShadow(0, 0, '#ff3b5c', 8, false, true);
      this.add.sprite(W / 2, 108, 'kael', 0).setOrigin(0.5, 1);
      XL.music(SONGS.titulo);
      XL.playing(false);
      if (data && data.levels) this.levels(); else this.main();
      XL.ready();
    }
    main() {
      this.menu = new XL.Menu(this, {
        title: '', accent: '#ff3b5c', panel: 0x120a10,
        items: [
          { label: 'Jogar', action: () => this.levels() },
          { label: 'Música: ' + (XL.musicOn ? 'ligada' : 'desligada'), action: () => { toggleMusic(); this.main(); } },
          { label: 'Sair', action: () => XL.exit() }
        ],
        sfx, onBack: () => XL.exit()
      });
      this.menu.c.y = 36;
    }
    levels() {
      const items = LV.map((l, i) => {
        const open = i <= S.unlocked;
        const marks = (S.done[i] ? '✓ ' : '') + (l.secret ? (S.frag[i] ? '♥' : '·') : '');
        return {
          label: (i + 1) + '. ' + l.name,
          sub: open ? marks + (S.best[i] ? '  ' + XL.fmtTime(S.best[i]) : '') : 'bloqueada',
          disabled: !open, why: true,
          action: () => this.scene.start('play', { lv: i })
        };
      });
      const abil = Object.values(RELICS).filter(r => S.ab[r.key]).map(r => r.name);
      this.menu = new XL.Menu(this, {
        title: 'Escolha a fase', accent: '#ff3b5c', panel: 0x120a10, items, sel: Math.min(S.unlocked, LV.length - 1),
        message: 'Ⓐ pula  ·  Ⓧ corrente  ·  Ⓨ arma secundária (gasta cristais)  ·  ▼ agacha\n' +
          'Vida máxima ' + maxHp() + (abil.length ? '  ·  ' + abil.join(', ') : ''),
        sfx, onBack: () => this.main(), onDisabled: () => sfx('no')
      });
    }
    update(time, delta) {
      In.poll();
      this.far.tilePositionX += delta * 0.004;
      this.near.tilePositionX += delta * 0.012;
      if (this.menu) this.menu.update(delta / 1000);
    }
  }

  // ---------------------------------------------------------------- jogo
  class Play extends Phaser.Scene {
    constructor() { super('play'); }

    init(data) {
      this.lv = Math.max(0, Math.min(LV.length - 1, data.lv | 0));
      this.L = LV[this.lv];
      this.cp = data.cp || null;
      this.elapsed = data.elapsed || 0;
      this.crystals = data.crystals !== undefined ? data.crystals : 5;
      this.subweapon = data.sub || null;
      this.got = data.got || {};             // fragmento já pego nesta tentativa
      this.hp = maxHp();
      this.state = 'play'; this.stateT = 0; this.paused = false; this.menu = null;
      this.facing = 1; this.coyote = 0; this.jumpBuf = 0; this.jumps = 0;
      this.atk = 0; this.atkHit = null; this.crouch = false; this.invuln = 0; this.knockT = 0; this.walkT = 0;
      this.arena = false; this.boss = null; this.bossDead = false; this.doorOpen = false;
    }

    create() {
      const L = this.L, th = L.theme;
      makeTextures(this);
      makeBackground(this, th);
      const tk = makeTiles(this, th);
      const rows = L.rows, mw = this.mapW = rows[0].length, mh = this.mapH = rows.length;
      this.add.image(0, 0, 'vsky_' + th).setOrigin(0).setDisplaySize(W, H).setScrollFactor(0);
      if (ART.themes[th].moon) this.add.image(W * 0.72, 46, 'vmoon').setScrollFactor(0);
      this.far = this.add.tileSprite(0, 0, W, H, 'vfar_' + th).setOrigin(0).setScrollFactor(0);
      this.near = this.add.tileSprite(0, 0, W, H, 'vnear_' + th).setOrigin(0).setScrollFactor(0);
      if (ART.themes[th].indoor) { this.far.setAlpha(0.9); }

      const data = []; this.objs = [];
      for (let y = 0; y < mh; y++) {
        const r = [];
        for (let x = 0; x < mw; x++) {
          const ch = rows[y][x] || ' ';
          let t = -1;
          if (ch === '#') t = (y > 0 && rows[y - 1][x] === '#') || y === 0 ? TI.stone : TI.top;
          else if (ch === 'X') t = TI.crack;
          else if (ch === '-') t = TI.ledge;
          else if (ch === '^') t = TI.spikes;
          else if (ch !== ' ') this.objs.push({ ch, x, y });
          r.push(t);
        }
        data.push(r);
      }
      const map = this.map = this.make.tilemap({ data, tileWidth: T, tileHeight: T });
      const ts = map.addTilesetImage(tk, tk, T, T, 0, 0);
      const layer = this.layer = map.createLayer(0, ts, 0, 0);
      layer.setCollision([TI.stone, TI.top, TI.crack, TI.ledge]);
      layer.forEachTile(t => { if (t.index === TI.ledge) t.setCollision(false, false, true, false); });

      this.physics.world.gravity.y = G;
      this.physics.world.setBounds(0, 0, mw * T, mh * T + 300, true, true, false, false);

      this.enemies = this.physics.add.group();
      this.flyers = this.physics.add.group({ allowGravity: false });
      this.items = this.physics.add.group();
      this.lamps = [];
      this.altars = [];
      this.shots = this.physics.add.group({ allowGravity: false });
      this.mine = this.physics.add.group({ allowGravity: false });
      this.fires = [];

      let start = { x: 3 * T, y: 12 * T };
      for (const o of this.objs) {
        const cx = o.x * T + T / 2, by = (o.y + 1) * T;
        switch (o.ch) {
          case 'P': start = { x: cx, y: by }; break;
          case 'l': case 'D': case 'R': {
            const s = this.add.sprite(cx, by, 'lamparina', 0).setOrigin(0.5, 1).setDepth(3);
            s.drop = o.ch === 'D' ? 'adaga' : o.ch === 'R' ? 'runa' : null; s.anim = Math.random() * 4;
            this.lamps.push(s); break;
          }
          case 'h': this.addItem('coracao', cx, by - 6); break;
          case 'H': if (!S.frag[this.lv] && !this.got.frag) { const f = this.addItem('fragmento', cx, by - 8); f.body.setAllowGravity(false); this.tweens.add({ targets: f, y: f.y - 3, duration: 700, yoyo: true, repeat: -1 }); } break;
          case 'c': {
            const on = this.cp && Math.abs(this.cp.x - cx) < 2;
            const a = this.add.image(cx, by, on ? 'altarOn' : 'altar').setOrigin(0.5, 1).setDepth(2);
            this.altars.push({ x: cx, y: by, img: a, on }); break;
          }
          case 'z': this.addEnemy('andarilho', cx, by); break;
          case 'k': this.addEnemy('cavaleiro', cx, by); break;
          case 'a': this.addEnemy('sentinela', cx, by); break;
          case 'm': this.addFlyer('morcego', cx, o.y * T + 4); break;
          case 'f': this.addFlyer('espectro', cx, o.y * T + 8); break;
          case 'A': this.arenaX = o.x; break;
          case 'B': this.bossPos = { x: cx, y: by }; break;
          case 'E': this.doorPos = { x: cx, y: by }; break;
        }
      }
      if (this.doorPos) this.door = this.add.image(this.doorPos.x, this.doorPos.y, 'porta').setOrigin(0.5, 1).setDepth(2);

      const p = this.player = this.physics.add.sprite(start.x, start.y, 'kael', 0).setOrigin(0.5, 1).setDepth(10);
      p.body.setSize(10, 24).setOffset(3, 4);
      p.body.setMaxVelocityY(TERM);
      p.setCollideWorldBounds(true);
      if (this.cp) { p.x = this.cp.x; p.y = this.cp.y; }
      this.chain = this.add.graphics().setDepth(11);

      this.physics.add.collider(p, layer);
      this.physics.add.collider(this.enemies, layer);
      this.physics.add.collider(this.items, layer);
      this.physics.add.overlap(p, this.items, (pl, it) => this.collect(it));
      this.physics.add.overlap(p, this.enemies, (pl, e) => this.touch(e));
      this.physics.add.overlap(p, this.flyers, (pl, e) => this.touch(e));
      this.physics.add.overlap(p, this.shots, (pl, s) => { this.hurt(s.dmg || 1, s.x); if (!s.keep) s.destroy(); });

      this.fx = this.add.particles(0, 0, 'px', { speed: { min: 30, max: 120 }, angle: { min: 0, max: 360 }, lifespan: 500, scale: { start: 1.2, end: 0 }, emitting: false }).setDepth(20);

      this.cam = this.cameras.main;
      this.camMinX = 0;
      this.cam.setBounds(0, 0, mw * T, mh * T);
      this.cam.centerOn(p.x, p.y - 30);
      this.cam.roundPixels = true;

      this.makeHud();
      XL.touch({ buttons: [['a', 'Ⓐ'], ['x', 'Ⓧ'], ['y', 'Ⓨ']] });
      XL.onAppPause = () => { if (!this.paused && this.state === 'play') this.openPause(); };
      XL.music(songFor(L));
      XL.playing(true);
      this.banner((this.lv + 1) + '. ' + L.name);
      this.events.once('shutdown', () => { XL.onAppPause = null; });
    }

    // ---------------------------------------------------------------- criação
    addItem(kind, x, y) {
      const it = this.items.create(x, y, kind, 0);
      it.kind = kind;
      it.body.setSize(it.width, it.height);
      it.life = kind === 'fragmento' ? Infinity : 9;
      return it;
    }
    addEnemy(kind, x, by) {
      const e = this.enemies.create(x, by, kind, 0).setOrigin(0.5, 1);
      e.kind = kind; e.dir = -1; e.anim = Math.random() * 2; e.awake = false; e.inv = 0; e.t = 0;
      if (kind === 'andarilho') { e.hp = this.lv >= 2 ? 2 : 1; e.body.setSize(10, 16).setOffset(3, 1); e.dmg = 1; }
      if (kind === 'cavaleiro') { e.hp = 4; e.body.setSize(12, 18).setOffset(2, 0); e.dmg = 2; e.mode = 'walk'; }
      if (kind === 'sentinela') { e.hp = 2; e.body.setSize(10, 16).setOffset(3, 1); e.dmg = 1; e.t = 1 + Math.random(); }
      e.body.setAllowGravity(false); e.body.moves = false;
      return e;
    }
    addFlyer(kind, x, y) {
      const e = this.flyers.create(x, y, kind, 0);
      e.kind = kind; e.home = { x, y }; e.anim = 0; e.awake = false; e.inv = 0; e.t = Math.random() * 6;
      if (kind === 'morcego') { e.hp = 1; e.dmg = 1; e.body.setSize(12, 6).setOffset(2, 1); }
      else { e.hp = 2; e.dmg = 1; e.body.setSize(12, 12).setOffset(2, 1); e.setAlpha(0.75); }
      return e;
    }

    makeHud() {
      this.hud = this.add.graphics().setScrollFactor(0).setDepth(900);
      this.crysIcon = this.add.image(10, 22, 'cristal', 0).setScrollFactor(0).setDepth(900);
      this.crysText = XL.text(this, 18, 16, '', 10, '#ff8aa0').setOrigin(0).setScrollFactor(0).setDepth(900);
      this.subIcon = this.add.image(50, 22, 'adaga', 0).setScrollFactor(0).setDepth(900).setVisible(false);
      this.timeText = XL.text(this, W - 8, 5, '', 10, '#e8dcc0').setOrigin(1, 0).setScrollFactor(0).setDepth(900);
    }
    drawHud() {
      const g = this.hud; g.clear();
      const mh = maxHp();
      g.fillStyle(0x000000, 0.55).fillRect(5, 5, mh * 4 + 4, 8);
      for (let i = 0; i < mh; i++) g.fillStyle(i < this.hp ? 0xff3b5c : 0x3a1a24, 1).fillRect(7 + i * 4, 7, 3, 4);
      this.crysText.setText(String(this.crystals));
      if (this.subweapon) { this.subIcon.setTexture(this.subweapon).setVisible(true); } else this.subIcon.setVisible(false);
      this.timeText.setText(XL.fmtTime(this.elapsed * 1000));
      this.timeText.x = XL.touchVisible() ? W - 30 : W - 8;
      const b = this.boss;
      if (b && !this.bossDead) {
        const bw = 140, x = W / 2 - bw / 2;
        g.fillStyle(0x000000, 0.6).fillRect(x - 1, H - 12, bw + 2, 6);
        g.fillStyle(0xd8203c, 1).fillRect(x, H - 11, bw * Math.max(0, b.hp) / b.maxHp, 4);
      }
    }
    banner(s, color) {
      const t = XL.text(this, W / 2, H * 0.3, s, 16, color || '#e8dcc0').setOrigin(0.5).setScrollFactor(0).setDepth(950);
      t.setShadow(0, 0, '#d8203c', 6, false, true);
      this.tweens.add({ targets: t, alpha: 0, delay: 1400, duration: 600, onComplete: () => t.destroy() });
    }
    burst(x, y, color, n) { this.fx.setParticleTint(color); this.fx.explode(n, x, y); }

    // ---------------------------------------------------------------- laço
    update(time, delta) {
      In.poll();
      const dt = Math.min(delta / 1000, 1 / 30);
      if (this.menu) { this.menu.update(dt); if (this.menu && this.menu.dead) this.menu = null; return; }
      if (this.paused) return;
      if ((In.hit('start') || In.hit('back')) && this.state === 'play') { this.openPause(); return; }
      if (this.state === 'dead') {
        this.stateT += dt;
        if (this.stateT > 1.6) this.scene.restart({ lv: this.lv, cp: this.cp, elapsed: this.elapsed, crystals: Math.max(5, this.crystals), sub: this.subweapon, got: this.got });
        return;
      }
      if (this.state === 'exit') { this.stateT += dt; if (this.stateT > 1 && !this.menu) this.levelDone(); return; }
      this.elapsed += dt;
      this.updatePlayer(dt);
      this.updateAttack(dt);
      this.updateEnemies(dt);
      this.updateShots(dt);
      this.updateItems(dt);
      this.updateWorld(dt);
      this.updateBoss(dt);
      this.updateCamera(dt);
      this.drawHud();
    }

    updatePlayer(dt) {
      const p = this.player, b = p.body;
      const onGround = b.blocked.down;
      if (onGround) { this.coyote = 0.08; this.jumps = 0; } else this.coyote -= dt;
      if (this.knockT > 0) { this.knockT -= dt; }
      const dir = this.knockT > 0 ? 0 : In.dx();
      const wantCrouch = onGround && In.down('down') && this.knockT <= 0;
      if (wantCrouch !== this.crouch) {
        this.crouch = wantCrouch;
        if (wantCrouch) b.setSize(10, 15).setOffset(3, 13); else b.setSize(10, 24).setOffset(3, 4);
      }
      if (this.knockT <= 0) {
        const locked = this.atk > 0 && onGround;
        const target = (this.crouch || locked) ? 0 : dir * WALK;
        const acc = onGround ? 1400 : 900;
        let vx = b.velocity.x;
        if (vx < target) vx = Math.min(target, vx + acc * dt); else if (vx > target) vx = Math.max(target, vx - acc * dt);
        b.setVelocityX(vx);
        if (dir !== 0 && this.atk <= 0) this.facing = dir;
      }
      // pulo
      if (In.hit('a')) this.jumpBuf = 0.12; else this.jumpBuf -= dt;
      if (this.jumpBuf > 0 && this.knockT <= 0 && !this.crouch) {
        if (this.coyote > 0) { b.setVelocityY(-JUMP); this.jumpBuf = 0; this.coyote = 0; this.jumps = 1; sfx('jump'); }
        else if (S.ab.duplo && this.jumps < 2) {
          b.setVelocityY(-JUMP2); this.jumpBuf = 0; this.jumps = 2; sfx('jump2');
          this.burst(p.x, p.y, 0xffd0d8, 8);
        }
      }
      if (!In.down('a') && b.velocity.y < -CUT && this.knockT <= 0) b.setVelocityY(-CUT);

      // ataques
      if (In.hit('x') && this.atk <= 0 && this.knockT <= 0) {
        if (In.down('up') && !this.crouch) this.throwSub(); else { this.atk = 0.3; this.atkHit = new Set(); sfx('whip'); }
      }
      if (In.hit('y') && this.knockT <= 0 && this.atk <= 0) this.throwSub();

      // aparência
      p.setFlipX(this.facing < 0);
      let f = 0;
      if (this.knockT > 0) f = 8;
      else if (this.crouch) f = this.atk > 0 ? 7 : 6;
      else if (this.atk > 0) f = onGround ? 4 : 5;
      else if (!onGround) f = 3;
      else if (Math.abs(b.velocity.x) > 5) { this.walkT += dt * 8; f = 1 + Math.floor(this.walkT) % 2; }
      p.setFrame(f);
      if (this.invuln > 0) { this.invuln -= dt; p.setAlpha(Math.floor(this.invuln * 14) % 2 ? 0.3 : 1); } else p.setAlpha(1);

      // espinhos
      const tl = Math.floor((b.left + 1) / T), tr = Math.floor((b.right - 1) / T), ty = Math.floor((b.bottom - 1) / T);
      for (let tx = tl; tx <= tr; tx++) { const t = this.layer.getTileAt(tx, ty); if (t && t.index === TI.spikes && b.bottom > ty * T + 8) { this.hurt(2, tx * T + 8); break; } }
      if (p.y > this.mapH * T + 40) this.die();

      // porta
      if (this.doorOpen && Math.abs(p.x - this.door.x) < 10 && Math.abs(p.y - this.door.y) < 8) this.exitLevel();
      // altar
      for (const a of this.altars) {
        if (!a.on && Math.abs(p.x - a.x) < 10 && Math.abs(p.y - a.y) < 20) {
          a.on = true; a.img.setTexture('altarOn'); this.cp = { x: a.x, y: a.y };
          this.hp = maxHp(); sfx('altar'); this.burst(a.x, a.y - 14, 0xffd04a, 14);
        }
      }
    }

    chainRect() {
      const p = this.player, reach = S.ab.longa ? 60 : 42;
      const y = this.crouch ? p.y - 9 : p.y - 20;
      const x0 = this.facing > 0 ? p.x + 4 : p.x - 4 - reach;
      return new Phaser.Geom.Rectangle(x0, y - 5, reach, 10);
    }

    updateAttack(dt) {
      this.chain.clear();
      if (this.atk <= 0) return;
      this.atk -= dt;
      const t = 0.3 - this.atk;   // tempo desde o começo
      if (t < 0.06 || t > 0.2) {
        // preparação/recolhida: corrente curta atrás ou recolhendo
        if (t > 0.2 && this.atk > 0) this.drawChain(Math.max(0, (this.atk / 0.1)) * 0.6);
        return;
      }
      this.drawChain(1);
      const r = this.chainRect();
      const dmg = S.ab.rubra ? 2 : 1;
      const hitSprite = (e) => {
        if (!e.active || this.atkHit.has(e)) return;
        const bb = e.body ? new Phaser.Geom.Rectangle(e.body.x, e.body.y, e.body.width, e.body.height) : e.getBounds();
        if (Phaser.Geom.Intersects.RectangleToRectangle(r, bb)) { this.atkHit.add(e); this.damageEnemy(e, dmg); }
      };
      this.enemies.getChildren().slice().forEach(hitSprite);
      this.flyers.getChildren().slice().forEach(hitSprite);
      for (const l of this.lamps) {
        if (!l.active || this.atkHit.has(l)) continue;
        if (Phaser.Geom.Intersects.RectangleToRectangle(r, new Phaser.Geom.Rectangle(l.x - 4, l.y - 12, 8, 12))) { this.atkHit.add(l); this.breakLamp(l); }
      }
      // paredes rachadas
      const tiles = this.layer.getTilesWithinWorldXY(r.x, r.y, r.width, r.height);
      for (const tile of tiles) if (tile.index === TI.crack && !this.atkHit.has(tile)) { this.atkHit.add(tile); this.breakWall(tile); }
      // chefe
      if (this.boss && !this.bossDead) {
        for (const part of this.bossHitboxes()) {
          if (!this.atkHit.has(part) && Phaser.Geom.Intersects.RectangleToRectangle(r, part.rect)) { this.atkHit.add(part); this.hitBoss(dmg, part); }
        }
      }
    }
    drawChain(k) {
      const p = this.player, reach = (S.ab.longa ? 60 : 42) * k;
      const y = this.crouch ? p.y - 9 : p.y - 20;
      const g = this.chain;
      const x0 = p.x + this.facing * 6;
      const col = S.ab.rubra ? 0xff3b5c : 0xc9c3de;
      for (let d = 0; d < reach; d += 4) {
        g.fillStyle(col, 1).fillRect(Math.round(x0 + this.facing * d), y - 1, 3, 2);
        g.fillStyle(0x3a3248, 1).fillRect(Math.round(x0 + this.facing * d) + (this.facing > 0 ? 3 : -1), y - 1, 1, 2);
      }
      if (k >= 1) { g.fillStyle(0xffd04a, 1).fillRect(Math.round(x0 + this.facing * reach) - 2, y - 2, 4, 4); }
    }

    throwSub() {
      const w = this.subweapon;
      if (!w) { sfx('no'); return; }
      const cost = w === 'adaga' ? 1 : 3;
      if (this.crystals < cost) { sfx('no'); return; }
      const mine = this.mine.getChildren().filter(m => m.active).length;
      if (mine >= 3) return;
      this.crystals -= cost;
      const p = this.player;
      const s = this.mine.create(p.x + this.facing * 6, p.y - 20, w, 0);
      s.kind = w; s.dmg = w === 'adaga' ? 1 : 2; s.hit = new Set();
      if (w === 'adaga') { s.setFlipX(this.facing < 0); s.body.setVelocityX(this.facing * 280); s.life = 0.9; }
      else { s.body.setAllowGravity(true); s.body.setVelocity(this.facing * 140, -230); s.life = 3; }
      this.atk = 0.2; this.atkHit = new Set();
      sfx('sub');
    }

    breakLamp(l) {
      sfx('lamp'); this.burst(l.x, l.y - 8, 0xffd04a, 10);
      const r = Math.random();
      if (l.drop) this.addItem(l.drop, l.x, l.y - 10);
      else if (r < 0.75) this.addItem('cristal', l.x, l.y - 10);
      else this.addItem('coracao', l.x, l.y - 10);
      l.destroy();
    }
    breakWall(tile) {
      this.map.removeTileAt(tile.x, tile.y);
      sfx('break'); this.cam.shake(80, 0.004);
      this.burst(tile.pixelX + 8, tile.pixelY + 8, 0x8a7e96, 12);
    }

    collect(it) {
      if (!it.active) return;
      if (it.kind === 'cristal') { this.crystals = Math.min(99, this.crystals + 1); sfx('crystal'); }
      else if (it.kind === 'coracao') { this.hp = Math.min(maxHp(), this.hp + 3); sfx('heart'); }
      else if (it.kind === 'adaga' || it.kind === 'runa') { this.subweapon = it.kind; sfx('heart'); this.banner(it.kind === 'adaga' ? 'Adaga  ·  Ⓨ (1 cristal)' : 'Runa de fogo  ·  Ⓨ (3 cristais)'); }
      else if (it.kind === 'fragmento') {
        this.got.frag = true; S.frag[this.lv] = true; persist();
        this.hp = maxHp(); sfx('relic');
        this.banner('Fragmento de vida  ·  vida máxima ' + maxHp(), '#ffd04a');
      }
      this.burst(it.x, it.y, 0xff3b5c, 8);
      it.destroy();
    }

    touch(e) {
      if (!e.active || e.dying || this.state !== 'play') return;
      this.hurt(e.dmg || 1, e.x);
    }
    damageEnemy(e, n) {
      if (!e.active || e.dying || e.inv > 0) return;
      e.hp -= n; e.inv = 0.25;
      sfx('hit');
      if (e.hp <= 0) {
        e.dying = true; if (e.body) e.body.enable = false;
        sfx('kill');
        this.burst(e.x, e.y - 8, e.kind === 'espectro' ? 0xa8d8ff : 0xff3b5c, 14);
        if (Math.random() < 0.35) this.addItem('cristal', e.x, e.y - 10);
        this.tweens.add({ targets: e, alpha: 0, duration: 200, onComplete: () => e.destroy() });
      } else if (e.kind === 'cavaleiro' && e.body) { e.body.setVelocityX(Math.sign(e.x - this.player.x) * 60); e.knock = 0.2; }
    }

    hurt(n, fromX) {
      if (this.invuln > 0 || this.state !== 'play') return;
      this.hp -= n; sfx('hurt'); XL.buzz(60); this.cam.shake(120, 0.006);
      if (this.hp <= 0) { this.die(); return; }
      this.invuln = 1.2; this.knockT = 0.35; this.atk = 0; this.chain.clear();
      if (this.crouch) { this.crouch = false; this.player.body.setSize(10, 24).setOffset(3, 4); }
      this.player.body.setVelocity(this.player.x < fromX ? -110 : 110, -200);
    }
    die() {
      if (this.state !== 'play') return;
      this.state = 'dead'; this.stateT = 0; this.hp = 0;
      sfx('hurt'); XL.buzz(150); XL.musicStop();
      const p = this.player;
      p.setFrame(8); p.setAlpha(1); p.body.setVelocity(0, -180); p.body.checkCollision.none = true; p.setCollideWorldBounds(false);
      this.tweens.add({ targets: p, alpha: 0, delay: 600, duration: 700 });
    }

    // ---------------------------------------------------------------- inimigos
    updateEnemies(dt) {
      const p = this.player, cam = this.cam;
      const near = (e, m) => e.x > cam.scrollX - m && e.x < cam.scrollX + W + m && e.y > cam.scrollY - m && e.y < cam.scrollY + H + m;
      for (const e of this.enemies.getChildren()) {
        if (e.dying) continue;
        if (!e.awake) { if (near(e, 24)) { e.awake = true; if (e.kind !== 'sentinela') { e.body.moves = true; e.body.setAllowGravity(true); } } else continue; }
        if (e.inv > 0) { e.inv -= dt; e.setAlpha(Math.floor(e.inv * 30) % 2 ? 0.5 : 1); } else e.setAlpha(1);
        const b = e.body; e.t += dt;
        const dx = p.x - e.x, adx = Math.abs(dx);
        if (e.kind === 'andarilho') {
          if (adx < 200 && Math.abs(p.y - e.y) < 60) e.dir = Math.sign(dx) || e.dir;
          this.edgeTurn(e);
          b.setVelocityX(e.dir * 30);
          e.anim += dt * 4; e.setFrame(Math.floor(e.anim) % 2); e.setFlipX(e.dir > 0);
        } else if (e.kind === 'cavaleiro') {
          if (e.knock > 0) { e.knock -= dt; continue; }
          if (e.mode === 'walk') {
            if (adx < 160 && Math.abs(p.y - e.y) < 40) e.dir = Math.sign(dx) || e.dir;
            this.edgeTurn(e);
            b.setVelocityX(e.dir * 22);
            if (adx < 44 && Math.abs(p.y - e.y) < 30 && Math.sign(dx) === e.dir) { e.mode = 'wind'; e.t = 0; b.setVelocityX(0); }
          } else if (e.mode === 'wind') {
            e.x += Math.sin(e.t * 60) * 0.3;
            if (e.t > 0.4) { e.mode = 'thrust'; e.t = 0; sfx('whip'); }
          } else if (e.mode === 'thrust') {
            const lx = e.x + e.dir * 8, rect = new Phaser.Geom.Rectangle(e.dir > 0 ? lx : lx - 26, e.y - 14, 26, 6);
            if (!this.lance) this.lance = this.add.graphics().setDepth(9);
            this.lance.clear().fillStyle(0xc9c3de, 1).fillRect(rect.x, rect.y + 2, 26, 2).fillStyle(0xffffff, 1).fillRect(e.dir > 0 ? rect.x + 23 : rect.x, rect.y + 1, 3, 4);
            if (Phaser.Geom.Intersects.RectangleToRectangle(rect, this.playerRect())) this.hurt(2, e.x);
            if (e.t > 0.3) { e.mode = 'walk'; this.lance.clear(); }
          }
          e.setFlipX(e.dir > 0);
        } else if (e.kind === 'sentinela') {
          e.setFlipX(dx > 0);
          if (e.t > 2.2 && adx < 260 && Math.abs(p.y - e.y) < 100) {
            e.t = 0;
            const a = this.shots.create(e.x + Math.sign(dx) * 6, e.y - 10, 'flecha', 0);
            a.body.setVelocityX(Math.sign(dx) * 150); a.setFlipX(dx < 0); a.life = 3; a.dmg = 1; a.body.setSize(10, 3);
            sfx('shot');
          }
        }
        if (e.y > this.mapH * T + 40) e.destroy();
      }
      for (const e of this.flyers.getChildren()) {
        if (e.dying) continue;
        if (!e.awake) { if (near(e, 0)) e.awake = true; else continue; }
        if (e.inv > 0) e.inv -= dt;
        e.t += dt; e.anim += dt * 8;
        if (e.kind === 'morcego') {
          e.setFrame(Math.floor(e.anim) % 2);
          if (!e.swoop) { if (Math.abs(p.x - e.x) < 110 && Math.abs(p.y - e.y) < 120) { e.swoop = true; e.dir = Math.sign(p.x - e.x) || 1; e.baseY = p.y - 18; } }
          else {
            e.x += e.dir * 70 * dt;
            e.y += (e.baseY + Math.sin(e.t * 4) * 14 - e.y) * Math.min(1, 3 * dt);
            if (Math.abs(p.x - e.x) > 220) { e.dir = Math.sign(p.x - e.x); e.baseY = p.y - 18; }
          }
        } else {
          const dx = p.x - e.x, dy = (p.y - 18) - e.y, d = Math.hypot(dx, dy) || 1;
          e.x += dx / d * 32 * dt; e.y += dy / d * 32 * dt + Math.sin(e.t * 3) * 0.3;
          e.setFlipX(dx > 0); e.setAlpha(0.55 + Math.sin(e.t * 4) * 0.2);
        }
      }
    }
    edgeTurn(e) {
      const b = e.body;
      if (b.blocked.left) e.dir = 1; else if (b.blocked.right) e.dir = -1;
      if (b.blocked.down) {
        const ax = e.dir > 0 ? b.right + 2 : b.left - 2;
        const t = this.layer.getTileAtWorldXY(ax, b.bottom + 2);
        if (!t || !t.collides) e.dir = -e.dir;
      }
    }
    playerRect() { const b = this.player.body; return new Phaser.Geom.Rectangle(b.x, b.y, b.width, b.height); }

    updateShots(dt) {
      for (const s of this.shots.getChildren()) {
        s.life -= dt;
        if (s.wave) { s.t = (s.t || 0) + dt; s.y = s.baseY + Math.sin(s.t * 6) * 14; }
        const t = s.ghost ? null : this.layer.getTileAtWorldXY(s.x, s.y);
        if (s.life <= 0 || (t && t.collides && t.index !== TI.ledge)) { s.destroy(); continue; }
      }
      for (const s of this.mine.getChildren()) {
        s.life -= dt;
        const t = this.layer.getTileAtWorldXY(s.x, s.y);
        if (s.kind === 'runa' && t && t.collides && s.body.velocity.y > 0) { this.fire(s.x, t.pixelY); s.destroy(); continue; }
        if (s.life <= 0 || (s.kind === 'adaga' && t && t.collides && t.index !== TI.ledge)) { s.destroy(); continue; }
        const r = new Phaser.Geom.Rectangle(s.x - 4, s.y - 4, 8, 8);
        for (const e of this.enemies.getChildren().concat(this.flyers.getChildren())) {
          if (e.dying || s.hit.has(e) || !e.body) continue;
          if (Phaser.Geom.Intersects.RectangleToRectangle(r, new Phaser.Geom.Rectangle(e.body.x, e.body.y, e.body.width, e.body.height))) {
            s.hit.add(e); this.damageEnemy(e, s.dmg);
            if (s.kind === 'adaga') { s.life = 0; break; }
          }
        }
        if (this.boss && !this.bossDead) for (const part of this.bossHitboxes()) {
          if (!s.hit.has(part) && Phaser.Geom.Intersects.RectangleToRectangle(r, part.rect)) { s.hit.add(part); this.hitBoss(s.dmg, part); if (s.kind === 'adaga') s.life = 0; }
        }
      }
      for (let i = this.fires.length - 1; i >= 0; i--) {
        const f = this.fires[i];
        f.life -= dt; f.img.setScale(1, 0.8 + Math.sin(f.life * 30) * 0.2);
        const r = new Phaser.Geom.Rectangle(f.x - 10, f.y - 16, 20, 16);
        for (const e of this.enemies.getChildren().concat(this.flyers.getChildren())) {
          if (e.dying || !e.body || f.hit.has(e)) continue;
          if (Phaser.Geom.Intersects.RectangleToRectangle(r, new Phaser.Geom.Rectangle(e.body.x, e.body.y, e.body.width, e.body.height))) { f.hit.add(e); this.damageEnemy(e, 2); }
        }
        if (this.boss && !this.bossDead) for (const part of this.bossHitboxes()) if (!f.hit.has(part) && Phaser.Geom.Intersects.RectangleToRectangle(r, part.rect)) { f.hit.add(part); this.hitBoss(2, part); }
        if (f.life <= 0) { f.img.destroy(); f.img2.destroy(); this.fires.splice(i, 1); }
      }
    }
    fire(x, groundY) {
      sfx('fire');
      const img = this.add.image(x - 5, groundY, 'chama').setOrigin(0.5, 1).setDepth(12);
      const img2 = this.add.image(x + 5, groundY, 'chama').setOrigin(0.5, 1).setDepth(12).setFlipX(true);
      this.fires.push({ x, y: groundY, life: 0.8, img, img2, hit: new Set() });
    }

    updateItems(dt) {
      for (const it of this.items.getChildren()) {
        if (it.life !== Infinity) { it.life -= dt; if (it.life < 2) it.setAlpha(Math.floor(it.life * 10) % 2 ? 0.3 : 1); if (it.life <= 0) it.destroy(); }
      }
    }
    updateWorld(dt) {
      for (const l of this.lamps) if (l.active) { l.anim += dt * 6; l.setFrame(Math.floor(l.anim) % 2); }
    }

    updateCamera(dt) {
      const p = this.player, cam = this.cam;
      if (this.arenaX !== undefined && !this.arena && p.x > (this.arenaX + 3) * T) this.startArena();
      const tx = p.x - W / 2 + this.facing * 24, ty = p.y - H * 0.68;
      let sx = cam.scrollX + (tx - cam.scrollX) * Math.min(1, 6 * dt);
      let sy = cam.scrollY + (ty - cam.scrollY) * Math.min(1, 6 * dt);
      sx = XL.clamp(sx, this.camMinX, this.mapW * T - W);
      sy = XL.clamp(sy, this.camMinY || 0, Math.max(0, (this.camMaxY || this.mapH * T) - H));
      cam.scrollX = Math.round(sx); cam.scrollY = Math.round(sy);
      this.far.tilePositionX = cam.scrollX * 0.15; this.near.tilePositionX = cam.scrollX * 0.35;
      this.far.tilePositionY = 0; this.near.tilePositionY = 0;
    }

    // ---------------------------------------------------------------- chefes
    startArena() {
      this.arena = true;
      const ax = this.arenaX, by = this.bossPos.y;
      // fecha a entrada da arena
      for (let y = Math.floor(by / T) - 14; y < Math.floor(by / T); y++) if (y >= 0 && !this.layer.getTileAt(ax, y)) this.map.putTileAt(TI.stone, ax, y);
      this.camMinX = ax * T;
      const floorRow = Math.floor(by / T);
      this.camMaxY = (floorRow + 2) * T;
      this.camMinY = Math.max(0, (floorRow + 2) * T - H);
      this.arenaL = (ax + 1) * T; this.arenaR = (this.mapW - 1) * T; this.arenaFloor = by;
      this.arenaTop = Math.max(0, by - 13 * T);
      sfx('roar'); this.cam.shake(300, 0.008);
      XL.music(SONGS.chefe);
      const k = this.L.boss, bp = this.bossPos;
      let b;
      if (k === 1) { b = this.add.sprite(bp.x, this.arenaTop + 40, 'gargula').setScale(1.3); b.maxHp = 12; b.name2 = 'Gárgula de Pedra'; b.mode = 'perch'; b.side = 1; }
      if (k === 2) { b = this.add.sprite(bp.x, bp.y, 'sacerdote').setOrigin(0.5, 1).setScale(1.2); b.maxHp = 16; b.name2 = 'Sacerdote Afogado'; b.mode = 'cast'; }
      if (k === 3) { b = this.add.sprite(bp.x, bp.y, 'grimorio').setScale(1.2); b.maxHp = 18; b.name2 = 'Grimório Vivo'; b.mode = 'fly'; b.cx = (this.arenaL + this.arenaR) / 2; b.cy = this.arenaTop + 70; }
      if (k === 4) { b = this.add.sprite(bp.x, bp.y + 40, 'vermeCabeca').setScale(1.3); b.maxHp = 20; b.name2 = 'Verme das Minas'; b.mode = 'under'; b.segs = []; for (let i = 0; i < 6; i++) b.segs.push(this.add.image(b.x, b.y, 'vermeSeg').setScale(1.2).setDepth(7).setVisible(false)); b.trail = []; b.setVisible(false); }
      if (k === 5) { b = this.add.sprite(bp.x, bp.y, 'arauto').setOrigin(0.5, 1).setScale(1.25); b.maxHp = 30; b.name2 = 'Arauto Rubro'; b.mode = 'walk'; b.vy = 0; }
      b.setDepth(8); b.kind = k; b.hp = b.maxHp; b.t = 0; b.modeT = 1.5; b.inv = 0; b.cycle = 0;
      this.boss = b;
      this.banner(b.name2, '#ff3b5c');
    }

    bossHitboxes() {
      const b = this.boss; if (!b || !b.visible) return [];
      if (b.kind === 4) {
        if (b.mode !== 'leap') return [];
        b._head = b._head || { boss: true };
        b._head.rect = new Phaser.Geom.Rectangle(b.x - 16, b.y - 16, 32, 32);
        return [b._head];
      }
      if (b.kind === 2 && b.mode === 'fade') return [];
      b._box = b._box || { boss: true };
      const bb = b.getBounds();
      b._box.rect = new Phaser.Geom.Rectangle(bb.x + bb.width * 0.15, bb.y + bb.height * 0.1, bb.width * 0.7, bb.height * 0.85);
      return [b._box];
    }
    hitBoss(n) {
      const b = this.boss;
      if (!b || b.inv > 0 || this.bossDead) return;
      b.hp -= n; b.inv = 0.35;
      sfx('bossHit'); this.burst(this.player.x + this.facing * 30, this.player.y - 20, 0xffffff, 10);
      if (b.hp <= 0) this.bossDefeated();
    }
    bossDefeated() {
      const b = this.boss;
      this.bossDead = true; XL.musicStop(); sfx('roar');
      this.shots.clear(true, true);
      this.flyers.getChildren().slice().forEach(f => this.damageEnemy(f, 99));
      for (let i = 0; i < 8; i++) this.time.delayedCall(i * 150, () => { this.burst(b.x + (Math.random() - 0.5) * 40, b.y - Math.random() * 40, [0xff3b5c, 0xffd04a, 0xffffff][i % 3], 16); sfx('kill'); });
      if (b.segs) b.segs.forEach(s => this.tweens.add({ targets: s, alpha: 0, duration: 800 }));
      this.tweens.add({ targets: b, alpha: 0, duration: 1000, delay: 500, onComplete: () => b.destroy() });
      this.time.delayedCall(1400, () => {
        const rel = RELICS[this.L.boss];
        if (rel && !S.ab[rel.key]) { S.ab[rel.key] = true; persist(); sfx('relic'); this.relicMsg(rel); }
        this.openDoor();
      });
    }
    relicMsg(rel) {
      this.paused = true; this.physics.pause(); XL.playing(false);
      this.menu = new XL.Menu(this, {
        title: rel.name, accent: '#ffd04a', panel: 0x120a10, message: rel.text,
        items: [{ label: 'Continuar', action: () => { this.menu = null; this.paused = false; this.physics.resume(); XL.playing(true); if (rel.key === 'ferro') this.hp = maxHp(); } }],
        sfx
      });
    }
    openDoor() {
      if (!this.door) return;
      this.doorOpen = true; this.door.setTexture('portaAberta'); sfx('door');
      this.burst(this.door.x, this.door.y - 16, 0xffd04a, 20);
    }

    shoot(tex, x, y, vx, vy, o) {
      const s = this.shots.create(x, y, tex, 0);
      s.body.setVelocity(vx, vy); s.life = 4; s.dmg = 1;
      Object.assign(s, o || {});
      if (s.grav) s.body.setAllowGravity(true);
      return s;
    }
    aimShot(tex, x, y, speed, spread, n, o) {
      const p = this.player, a0 = Math.atan2(p.y - 16 - y, p.x - x);
      for (let i = 0; i < n; i++) {
        const a = a0 + (i - (n - 1) / 2) * spread;
        this.shoot(tex, x, y, Math.cos(a) * speed, Math.sin(a) * speed, o);
      }
      sfx('shot');
    }

    updateBoss(dt) {
      const b = this.boss;
      if (!b || this.bossDead || !b.active) return;
      const p = this.player;
      b.t += dt; b.modeT -= dt;
      if (b.inv > 0) { b.inv -= dt; b.setAlpha(Math.floor(b.inv * 20) % 2 ? 0.5 : (b.kind === 2 && b.mode === 'fade' ? b.alpha : 1)); }
      const L = this.arenaL + 30, R = this.arenaR - 30, F = this.arenaFloor, Top = this.arenaTop;
      const touchBox = () => { const bx = this.bossHitboxes()[0]; if (bx && Phaser.Geom.Intersects.RectangleToRectangle(bx.rect, this.playerRect())) this.hurt(2, b.x); };

      if (b.kind === 1) { // Gárgula
        if (b.mode === 'perch') {
          b.x += ((b.side > 0 ? R : L) - b.x) * Math.min(1, 4 * dt); b.y += (Top + 46 - b.y) * Math.min(1, 4 * dt);
          b.setFlipX(b.side > 0 ? false : true);
          if (b.modeT <= 0) {
            b.cycle++;
            if (b.cycle % 2 === 0) { this.aimShot('pedra', b.x, b.y, 130, 0.25, b.hp < 6 ? 5 : 3); b.modeT = 0.6; b.mode = 'pause'; }
            else { b.mode = 'swoop'; b.sx = b.x; b.ex = b.side > 0 ? L : R; b.tt = 0; b.dur = b.hp < 6 ? 1.2 : 1.6; b.lowY = F - 20; }
          }
        } else if (b.mode === 'pause') { if (b.modeT <= 0) { b.mode = 'swoop'; b.sx = b.x; b.ex = b.side > 0 ? L : R; b.tt = 0; b.dur = 1.5; b.lowY = F - 20; } }
        else if (b.mode === 'swoop') {
          b.tt += dt / b.dur; const u = Math.min(1, b.tt);
          b.x = b.sx + (b.ex - b.sx) * u; b.y = Top + 46 + (b.lowY - Top - 46) * Math.sin(Math.PI * u);
          b.setFlipX(b.ex > b.sx);
          if (u >= 1) { b.side = -b.side; b.mode = 'perch'; b.modeT = 1.1; }
        }
        touchBox();
      } else if (b.kind === 2) { // Sacerdote
        if (b.mode === 'cast') {
          b.setFlipX(p.x > b.x);
          if (b.modeT <= 0) {
            const n = b.hp <= 8 ? 5 : 3;
            this.aimShot('orbe', b.x, b.y - 36, 120, 0.22, n, { ghost: false });
            if (b.hp <= 8) for (let i = 0; i < 3; i++) this.shoot('orbe', L + Math.random() * (R - L), Top + 10, 0, 90, { ghost: true, life: 4 });
            b.mode = 'wait'; b.modeT = 1.1;
          }
        } else if (b.mode === 'wait') { if (b.modeT <= 0) { b.mode = 'fade'; b.modeT = 0.45; } }
        else if (b.mode === 'fade') {
          b.setAlpha(Math.max(0, b.modeT / 0.45));
          if (b.modeT <= 0) {
            const spots = [L + 20, (L + R) / 2, R - 20].filter(x => Math.abs(x - p.x) > 70);
            b.x = spots[Math.floor(Math.random() * spots.length)] || L + 20;
            b.mode = 'appear'; b.modeT = 0.45;
          }
        } else if (b.mode === 'appear') { b.setAlpha(1 - Math.max(0, b.modeT / 0.45)); if (b.modeT <= 0) { b.setAlpha(1); b.mode = 'cast'; b.modeT = 0.5; } }
        if (b.mode !== 'fade') touchBox();
      } else if (b.kind === 3) { // Grimório
        const sp = b.hp <= 9 ? 1.25 : 1;
        b.x = b.cx + Math.sin(b.t * 0.7 * sp) * ((R - L) / 2);
        b.y = b.cy + Math.sin(b.t * 1.4 * sp) * 40;
        if (b.modeT <= 0) {
          b.modeT = b.hp <= 9 ? 1.1 : 1.6;
          const s = this.shoot('pagina', b.x, b.y, Math.sign(p.x - b.x) * 110, 0, { wave: true, baseY: b.y, ghost: true });
          sfx('shot');
          b.cycle++;
          if (b.hp <= 9 && b.cycle % 5 === 0 && this.flyers.countActive() < 3) { const m = this.addFlyer('morcego', b.x, b.y); m.awake = true; }
        }
        touchBox();
      } else if (b.kind === 4) { // Verme
        if (b.mode === 'under') {
          if (b.modeT <= 0) {
            b.mode = 'warn'; b.modeT = 0.8; b.tx = XL.clamp(p.x, L, R);
            this.cam.shake(700, 0.004); sfx('quake');
          }
        } else if (b.mode === 'warn') {
          if (Math.random() < 0.5) this.burst(b.tx + (Math.random() - 0.5) * 20, F, 0x7a6a5a, 2);
          if (b.modeT <= 0) {
            b.mode = 'leap'; b.x = b.tx; b.y = F + 20; b.vx = (b.tx < (L + R) / 2 ? 1 : -1) * (b.hp <= 10 ? 110 : 85); b.vy = -470;
            b.setVisible(true); b.trail = []; b.segs.forEach(s => s.setVisible(true)); b.spat = false;
            this.burst(b.x, F, 0x7a6a5a, 16); sfx('roar');
          }
        } else if (b.mode === 'leap') {
          b.vy += 600 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
          b.rotation = Math.atan2(b.vy, b.vx) - Math.PI / 2;
          b.trail.unshift({ x: b.x, y: b.y }); if (b.trail.length > 60) b.trail.pop();
          b.segs.forEach((s, i) => { const tp = b.trail[Math.min(b.trail.length - 1, (i + 1) * 5)]; s.setPosition(tp.x, tp.y); s.setVisible(tp.y < F + 6); });
          if (!b.spat && b.vy > 0 && b.hp <= 10) { b.spat = true; this.aimShot('pedra', b.x, b.y, 140, 0.3, 3, { grav: true }); }
          if (b.y > F + 30 && b.vy > 0) { b.mode = 'under'; b.modeT = 1.2; b.setVisible(false); b.segs.forEach(s => s.setVisible(false)); this.burst(b.x, F, 0x7a6a5a, 16); }
          touchBox();
          for (const s of b.segs) if (s.visible && Phaser.Geom.Intersects.RectangleToRectangle(new Phaser.Geom.Rectangle(s.x - 10, s.y - 10, 20, 20), this.playerRect())) this.hurt(2, s.x);
        }
      } else if (b.kind === 5) { // Arauto
        const angry = b.hp <= 15;
        b.setFlipX(p.x < b.x);
        if (b.mode === 'walk') {
          const dir = Math.sign(p.x - b.x);
          b.x += dir * (angry ? 45 : 32) * dt;
          if (Math.abs(p.x - b.x) < 40 && b.modeT <= 0) { b.mode = 'slashWind'; b.modeT = 0.35; }
          else if (b.modeT <= 0) { b.cycle++; if (b.cycle % 2) { b.mode = 'dashWind'; b.modeT = 0.45; } else { b.mode = 'wave'; b.modeT = 0.3; } }
        } else if (b.mode === 'slashWind') {
          if (b.modeT <= 0) {
            b.mode = 'slash'; b.modeT = 0.25; sfx('whip');
            const d = p.x < b.x ? -1 : 1, rect = new Phaser.Geom.Rectangle(d > 0 ? b.x : b.x - 46, b.y - 40, 46, 30);
            const g = this.add.graphics().setDepth(12); g.fillStyle(0xffffff, 0.7).fillRect(rect.x, rect.y + 12, rect.width, 4); this.tweens.add({ targets: g, alpha: 0, duration: 200, onComplete: () => g.destroy() });
            if (Phaser.Geom.Intersects.RectangleToRectangle(rect, this.playerRect())) this.hurt(3, b.x);
          }
        } else if (b.mode === 'slash') { if (b.modeT <= 0) { b.mode = 'walk'; b.modeT = angry ? 1.2 : 1.8; } }
        else if (b.mode === 'dashWind') {
          b.x += Math.sin(b.t * 70) * 0.5;
          if (b.modeT <= 0) { b.mode = 'dash'; b.dir = p.x < b.x ? -1 : 1; sfx('roar'); }
        } else if (b.mode === 'dash') {
          b.x += b.dir * (angry ? 260 : 210) * dt;
          if (b.x < L || b.x > R) { b.x = XL.clamp(b.x, L, R); b.mode = 'walk'; b.modeT = 1.4; this.cam.shake(150, 0.006); }
        } else if (b.mode === 'wave') {
          if (b.modeT <= 0) {
            const d = p.x < b.x ? -1 : 1;
            this.shoot('onda', b.x + d * 16, F - 5, d * 160, 0, { life: 3, dmg: 2, ghost: true });
            if (angry) this.shoot('onda', b.x - d * 16, F - 5, -d * 160, 0, { life: 3, dmg: 2, ghost: true });
            sfx('fire'); b.mode = 'walk'; b.modeT = angry ? 1.4 : 2;
          }
        }
        if (angry) {
          b.rain = (b.rain || 0) - dt;
          if (b.rain <= 0) { b.rain = 2.6; for (let i = 0; i < 4; i++) { const x = L + Math.random() * (R - L); this.shoot('chama', x, Top + 4, 0, 120, { life: 3, ghost: true, dmg: 2 }); } }
        }
        touchBox();
      }
    }

    // ---------------------------------------------------------------- menus
    openPause() {
      this.paused = true; this.physics.pause(); this.tweens.pauseAll(); this.time.paused = true; XL.playing(false);
      this.menu = new XL.Menu(this, {
        title: 'Pausa', accent: '#ff3b5c', panel: 0x120a10,
        items: [
          { label: 'Continuar', action: () => this.resume() },
          { label: this.cp ? 'Voltar ao altar' : 'Reiniciar fase', action: () => this.scene.restart({ lv: this.lv, cp: this.cp, elapsed: this.elapsed, crystals: this.crystals, sub: this.subweapon, got: this.got }) },
          { label: 'Escolher fase', action: () => this.scene.start('title', { levels: true }) },
          { label: 'Música: ' + (XL.musicOn ? 'ligada' : 'desligada'), action: () => { toggleMusic(); this.menu = null; this.openPause(); } },
          { label: 'Sair do jogo', action: () => XL.exit() }
        ],
        sfx, onBack: () => this.resume()
      });
    }
    resume() { this.menu = null; this.paused = false; this.physics.resume(); this.tweens.resumeAll(); this.time.paused = false; XL.playing(true); }

    exitLevel() {
      if (this.state !== 'play') return;
      this.state = 'exit'; this.stateT = 0; sfx('door');
      this.tweens.add({ targets: this.player, alpha: 0, duration: 600 });
    }
    levelDone() {
      XL.playing(false);
      const ms = Math.round(this.elapsed * 1000);
      S.done[this.lv] = true;
      if (!S.best[this.lv] || ms < S.best[this.lv]) S.best[this.lv] = ms;
      const last = this.lv === LV.length - 1;
      if (!last && this.lv + 1 > S.unlocked) S.unlocked = this.lv + 1;
      persist();
      const items = [];
      if (!last) items.push({ label: 'Próxima fase', action: () => this.scene.restart({ lv: this.lv + 1 }) });
      items.push({ label: 'Escolher fase', action: () => this.scene.start('title', { levels: true }) });
      items.push({ label: 'Sair do jogo', action: () => XL.exit() });
      const frags = Object.keys(S.frag).length, totalFrags = LV.filter(l => l.secret).length;
      this.menu = new XL.Menu(this, {
        title: last ? 'A vigília terminou' : 'Fase concluída', accent: '#ffd04a', panel: 0x120a10, items,
        message: (last ? 'Você venceu o Arauto Rubro e salvou o vale.\n' : '') +
          'Tempo ' + XL.fmtTime(ms) + '  ·  fragmentos de vida ' + frags + ' de ' + totalFrags,
        sfx, onBack: () => this.scene.start('title', { levels: true })
      });
    }
  }

  window.VIGILIA_GAME = new Phaser.Game({
    type: Phaser.AUTO, parent: 'game', width: W, height: H, backgroundColor: '#000000',
    pixelArt: true, roundPixels: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: 'arcade', arcade: { gravity: { y: G }, tileBias: 20, fps: 60 } },
    input: { gamepad: false }, audio: { noAudio: true },
    scene: [Title, Play]
  });
})();
