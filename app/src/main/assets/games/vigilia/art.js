/* Pixel art da Vigília Rubra, toda desenhada em código. */
(function () {
  const A = window.VIGILIA_ART = {};

  // ---------------------------------------------------------------- Kael (16x32)
  const head = [
    '................',
    '................',
    '......HHHH......',
    '.....HHHHHH.....',
    '....HHhhhhHH....',
    '....HhSSSSKH....',
    '....HhSESSKH....',
    '....HhSSSSKH....',
    '.....hSSSShH....',
    '.....RRRRRRR....',
    '....RRRRRRRRR...'
  ];
  const body = [
    '...CCCCCCCCCCR..',
    '...CcCCCCCCcCR..',
    '..SCcCCCCCCcC...',
    '..SCcCCCCCCcC...',
    '...CcCBBBBCcC...',
    '...CcCCCCCCcC...',
    '...CCCCCCCCCC...',
    '...DDDDDDDDDD...',
    '...DDDD..DDDD...'
  ];
  const legsIdle = [
    '...DDD....DDD...',
    '...DDD....DDD...',
    '...DDD....DDD...',
    '...DDD....DDD...',
    '...DDD....DDD...',
    '...LLL....LLL...',
    '..LLLL....LLLL..',
    '..LLLL....LLLL..',
    '................',
    '................',
    '................',
    '................'
  ].slice(0, 12);
  const legsW1 = [
    '...DDD....DDD...',
    '..DDD......DDD..',
    '..DDD......DDD..',
    '.DDD........DDD.',
    '.DDD........DDD.',
    '.LLL........LLL.',
    'LLLL........LLLL',
    'LLLL.........LLL',
    '................',
    '................',
    '................',
    '................'
  ];
  const legsW2 = [
    '....DDD..DDD....',
    '....DDD..DDD....',
    '.....DDDDDD.....',
    '.....DDDDDD.....',
    '.....DDDDDD.....',
    '.....LLLLLL.....',
    '....LLLLLLLL....',
    '....LLLLLLLL....',
    '................',
    '................',
    '................',
    '................'
  ];
  const legsJump = [
    '...DDD...DDD....',
    '...DDD....DDD...',
    '..DDD......DDD..',
    '..LLL......DDD..',
    '.LLLL......LLL..',
    '.LLL......LLLL..',
    '..........LLL...',
    '................',
    '................',
    '................',
    '................',
    '................'
  ];
  function frame(h, b, l) { return h.concat(b, l).slice(0, 32).map(r => (r + '................').slice(0, 16)); }
  // os quadros precisam de 32 linhas: cabeça 11 + corpo 9 + pernas 12
  const attackBody = body.map((r, i) => i === 2 || i === 3 ? '..SCcCCCCCCcCSSS' : r);
  const crouchHead = head.slice(2).concat([]);
  const crouch = ['................', '................', '................', '................', '................', '................', '................', '................',
    '................'].concat(crouchHead, [
    '...CCCCCCCCCCR..',
    '..SCcCCCCCCcCR..',
    '..SCcCBBBBCcC...',
    '...CCCCCCCCCC...',
    '..DDDDDDDDDDDD..',
    '.DDDD......DDDD.',
    '.LLLL......LLLL.',
    'LLLLL......LLLLL',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................'
  ]).slice(0, 32);
  const crouchAtk = crouch.map((r, i) => (i === 19 || i === 20) ? r.slice(0, 13) + 'SSS' : r);
  const hurtHead = head.map((r, i) => i === 6 ? '....HhSSESKH....' : r);
  A.kael = [
    frame(head, body, legsIdle),       // 0 parado
    frame(head, body, legsW1),         // 1 andando
    frame(head, body, legsW2),         // 2 andando
    frame(head, body, legsJump),       // 3 pulo
    frame(head, attackBody, legsIdle), // 4 ataque
    frame(head, attackBody, legsJump), // 5 ataque no ar
    crouch,                            // 6 agachado
    crouchAtk,                         // 7 ataque agachado
    frame(hurtHead, body, legsJump)    // 8 dor
  ];
  A.kaelPal = { H: '#4e4a7a', h: '#2e2a50', S: '#f2c9a0', E: '#1a1020', K: '#c99a78', R: '#ff2a48', C: '#6f6aa8', c: '#4a4680', B: '#e0b040', D: '#33304e', L: '#8a5a30' };

  // ---------------------------------------------------------------- inimigos
  A.andarilho = [[
    '................',
    '.....GGGGG......',
    '....GGGGGGG.....',
    '....GEGGEGG.....',
    '....GGGGGGG.....',
    '.....GgggG......',
    '......GG........',
    '...TTTTTTTT.....',
    '..TTTTTTTTTT....',
    '..GTTTTTTTTG....',
    '..GTTTTTTTTG....',
    '...TTTTTTTT.....',
    '...TTTTTTTT.....',
    '...TTT..TTT.....',
    '...TT....TT.....',
    '...GG....GG.....',
    '..GGG....GGG....',
    '................'
  ], [
    '................',
    '.....GGGGG......',
    '....GGGGGGG.....',
    '....GEGGEGG.....',
    '....GGGGGGG.....',
    '.....GgggG......',
    '......GG........',
    '...TTTTTTTT.....',
    '..TTTTTTTTTTG...',
    '..GTTTTTTTT.G...',
    '..GTTTTTTTT.....',
    '...TTTTTTTT.....',
    '...TTTTTTTT.....',
    '....TTTTTT......',
    '....TT..TT......',
    '....GG..GG......',
    '...GGG..GGG.....',
    '................'
  ]];
  A.andarilhoPal = { G: '#8aa07a', g: '#4a5a3e', E: '#ff3b3b', T: '#4a3a5a' };

  A.morcego = [[
    'B..............B',
    'BB....BBBB....BB',
    'BBB..BBBBBB..BBB',
    '.BBBBBRBBRBBBBB.',
    '..BBBBBBBBBBBB..',
    '....BB.ww.BB....',
    '................',
    '................'
  ], [
    '................',
    '......BBBB......',
    '....BBBBBBBB....',
    '..BBBBRBBRBBBB..',
    '.BBBBBBBBBBBBBB.',
    'BB..BB.ww.BB..BB',
    'B..............B',
    '................'
  ]];
  A.morcegoPal = { B: '#5a3a6a', R: '#ff3b3b', w: '#e8e0d0' };

  A.cavaleiro = [[
    '................',
    '.....MMMMM......',
    '....MMMMMMM.....',
    '....MmRRRmM.....',
    '....MMMMMMM.....',
    '.....MMMMM......',
    '...MMMMMMMMM....',
    '..MMMmmmmmMMM...',
    '..MMMMMMMMMMM...',
    '..MMMmmmmmMMM...',
    '...MMMMMMMMM....',
    '...MMMMMMMMM....',
    '...MMMM.MMMM....',
    '...MMM...MMM....',
    '...MMM...MMM....',
    '...MMM...MMM....',
    '..MMMM...MMMM...',
    '..MMMM...MMMM...',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................'
  ]];
  A.cavaleiroPal = { M: '#8a8a9a', m: '#5a5a6a', R: '#ff3b3b' };

  A.sentinela = [[
    '................',
    '......WWWW......',
    '.....WWWWWW.....',
    '.....WEWWEW.....',
    '.....WWWWWW.....',
    '......WwwW......',
    '.......WW.......',
    '....QQQQQQQQ....',
    '...QWQQQQQQWQ.Y.',
    '...QWQQQQQQWQYY.',
    '...QQQQQQQQQQ.Y.',
    '....QQQQQQQQ..Y.',
    '....QQQQQQQQ.YY.',
    '....QQQ..QQQ.Y..',
    '....WW....WW....',
    '....WW....WW....',
    '...WWW....WWW...',
    '................'
  ]];
  A.sentinelaPal = { W: '#e8e0d0', w: '#9a9080', E: '#ff3b3b', Q: '#6a5040', Y: '#c9a24a' };

  A.espectro = [[
    '......VVVV......',
    '....VVVVVVVV....',
    '...VVVVVVVVVV...',
    '..VVVEEVVEEVVV..',
    '..VVVEEVVEEVVV..',
    '..VVVVVVVVVVVV..',
    '..VVVVVOOVVVVV..',
    '..VVVVVOOVVVVV..',
    '..VVVVVVVVVVVV..',
    '..VVVVVVVVVVVV..',
    '..VVV.VVVV.VVV..',
    '..VV...VV...VV..',
    '..V....VV....V..',
    '.......V........'
  ]];
  A.espectroPal = { V: '#a8d8ff', E: '#102040', O: '#102040' };

  // ---------------------------------------------------------------- itens
  A.cristal = [['...R...', '..RrR..', '.RrWrR.', 'RrrrrrR', '.RrrrR.', '..RrR..', '...R...']];
  A.cristalPal = { R: '#ff3b5c', r: '#c01838', W: '#ffd0d8' };
  A.coracao = [['.RR.RR.', 'RWRRRRR', 'RRRRRRR', 'RRRRRRR', '.RRRRR.', '..RRR..', '...R...']];
  A.coracaoPal = { R: '#ff3b5c', W: '#ffd0d8' };
  A.fragmento = [[
    '..RR..RR..',
    '.RWRRRRRR.',
    'RWRRRRRRRR',
    'RRRRRRRRRR',
    'RRRRYYRRRR',
    '.RRRYYRRR.',
    '..RRRRRR..',
    '...RRRR...',
    '....RR....',
    '..........'
  ]];
  A.fragmentoPal = { R: '#ff3b5c', W: '#ffd0d8', Y: '#ffd04a' };
  A.adaga = [['..........', 'YW........', 'YWWWWWWWWS', 'YW........', '..........']];
  A.adagaPal = { Y: '#c9a24a', W: '#e8e8f0', S: '#ffffff' };
  A.runa = [['..RRRR..', '.RYYYYR.', 'RYRYYRYR', 'RYYRRYYR', 'RYYRRYYR', 'RYRYYRYR', '.RYYYYR.', '..RRRR..']];
  A.runaPal = { R: '#d8203c', Y: '#ffd04a' };
  A.flecha = [['W.........', 'WWWWWWWWYY', 'W.........']];
  A.flechaPal = { W: '#e8e0d0', Y: '#c9a24a' };
  A.lamparina = [[
    '...YY...',
    '..YWWY..',
    '..YOOY..',
    '.KYOOYK.',
    '.K.YY.K.',
    '.KKKKKK.',
    '...KK...',
    '...KK...',
    '...KK...',
    '...KK...',
    '..KKKK..',
    '.KKKKKK.'
  ], [
    '...Y....',
    '..YWWY..',
    '..YOOYY.',
    '.KYOOYK.',
    '.K.YY.K.',
    '.KKKKKK.',
    '...KK...',
    '...KK...',
    '...KK...',
    '...KK...',
    '..KKKK..',
    '.KKKKKK.'
  ]];
  A.lamparinaPal = { Y: '#ffd04a', W: '#ffffff', O: '#ff8a2a', K: '#6a6a7a' };

  // ---------------------------------------------------------------- temas
  A.themes = {
    muralha: { sky: ['#140a1e', '#4a1a3a', '#c0503a'], stone: '#5a4e66', stoneDark: '#3a3248', top: '#8a7e96', moon: true, far: '#2a1430', near: '#3a2040', sil: 'castle' },
    capela: { sky: ['#05060f', '#0e1630', '#1a2a4a'], stone: '#3a4a60', stoneDark: '#22303e', top: '#6a8aa8', far: '#0c1424', near: '#142038', sil: 'arches', indoor: true },
    biblioteca: { sky: ['#0a0604', '#1e120a', '#2e1c10'], stone: '#5a3e2a', stoneDark: '#3a2618', top: '#8a6a4a', far: '#180e08', near: '#24160c', sil: 'shelves', indoor: true },
    minas: { sky: ['#030303', '#0e0a08', '#1a1410'], stone: '#4a3e34', stoneDark: '#2a221c', top: '#7a6a5a', far: '#0c0a08', near: '#16120e', sil: 'beams', indoor: true },
    cume: { sky: ['#1a0610', '#5a1020', '#e0603a'], stone: '#4a3a44', stoneDark: '#2e222a', top: '#a8909a', moon: true, far: '#3a0e1a', near: '#2a0a14', sil: 'peaks' }
  };
})();
