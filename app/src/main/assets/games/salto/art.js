/* Pixel art do Salto Neon, desenhada em código (nada de imagem externa). */
(function () {
  const A = window.SALTO_ART = {};

  // ---------------------------------------------------------------- herói (Faísca, um robozinho)
  const top = [
    '................',
    '......KKKK......',
    '....KKBBBBKK....',
    '...KBBBBBBBBK...',
    '...KBWWBBWWBK...',
    '..KBBWEBBWEBBK..',
    '..KBBWEBBWEBBK..',
    '..KBBBBBBBBBBK..',
    '..KbBBBBBBBBbK..',
    '..KSSSSSSSSSSK..',
    '...KbBBBBBBbK...',
    '...KbbBBBBbbK...'
  ];
  const hurtTop = top.slice();
  hurtTop[4] = '...KBBBBBBBBK...';
  hurtTop[5] = '..KBBEBEBEBEBK..';
  hurtTop[6] = '..KBBBEBBBEBBK..';
  const legs = {
    idle: ['....KbbbbbbK....', '....KFFKKFFK....', '...KFFK..KFFK...', '...KKK....KKK...'],
    w1: ['....KbbbbbbK....', '...KFFKKKFFK....', '..KFFK...KFFK...', '..KKK.....KKK...'],
    w2: ['....KbbbbbbK....', '.....KFFKFFK....', '.....KFFKFFK....', '.....KKK.KKK....'],
    jump: ['....KbbbbbbK....', '...KFFK..KFFK...', '...KKK....KKK...', '................']
  };
  A.hero = [top.concat(legs.idle), top.concat(legs.w1), top.concat(legs.w2), top.concat(legs.jump), hurtTop.concat(legs.jump)];
  A.heroPal = { K: '#1a1030', B: '#3ee6ff', b: '#1f8fbf', W: '#ffffff', E: '#1a1030', S: '#ff5cc8', F: '#ffd04a' };
  A.heroPalP = { K: '#2a0a10', B: '#ffb13b', b: '#d9601c', W: '#ffffff', E: '#2a0a10', S: '#fff36b', F: '#ff5cc8' };

  // ---------------------------------------------------------------- inimigos
  A.gosma = [[
    '................',
    '................',
    '................',
    '......GGGG......',
    '....GGGGGGGG....',
    '...GGgGGGGgGG...',
    '..GGWEGGGGWEGG..',
    '..GGWEGGGGWEGG..',
    '.GGGGGGGGGGGGGG.',
    '.GgGGGGGGGGGGgG.',
    'GGggggggggggggGG',
    '.GGGG.GGGG.GGGG.'
  ], [
    '................',
    '................',
    '................',
    '................',
    '.....GGGGGG.....',
    '...GGGgGGgGGG...',
    '..GGWEGGGGWEGG..',
    '.GGGWEGGGGWEGGG.',
    'GGGGGGGGGGGGGGGG',
    'GgGGGGGGGGGGGGgG',
    'GGggggggggggggGG',
    'GGGGGGGGGGGGGGGG'
  ]];
  A.gosmaPal = { G: '#7cff6b', g: '#3fb83a', W: '#ffffff', E: '#13301a' };

  A.espinho = [[
    '.......R........',
    '...R...R...R....',
    '....R.RRR.R.....',
    '.....RRRRR......',
    '.R..RRRRRRR..R..',
    '..RRRRRRRRRRR...',
    '...RRWERRWERR...',
    'RRRRRWERRWERRRRR',
    '...RRRRRRRRRR...',
    '..RRRrrrrrrRRR..',
    '.R..RRRRRRR..R..',
    '...RRRRRRRRR....',
    '....RrrrrrRR....',
    '.....RRRRRR.....',
    '....KK....KK....',
    '................'
  ], [
    '................',
    '..R....R....R...',
    '...R..RRR..R....',
    '.....RRRRR......',
    'R...RRRRRRR...R.',
    '.RRRRRRRRRRRRR..',
    '...RRWERRWERR...',
    '.RRRRWERRWERRRR.',
    '...RRRRRRRRRR...',
    '..RRRrrrrrrRRR..',
    'R...RRRRRRR...R.',
    '...RRRRRRRRR....',
    '....RrrrrrRR....',
    '.....RRRRRR.....',
    '.....KK..KK.....',
    '................'
  ]];
  A.espinhoPal = { R: '#ff5c7a', r: '#b8304e', W: '#ffffff', E: '#2a0a14', K: '#2a0a14' };

  A.morcego = [[
    '................',
    'P..............P',
    'PP............PP',
    'PPP...PPPP...PPP',
    'PPPP.PPPPPP.PPPP',
    '.PPPPPWPPWPPPPP.',
    '..PPPPEPPEPPPP..',
    '...PPPPPPPPPP...',
    '....PP.pp.PP....',
    '.......pp.......',
    '................',
    '................'
  ], [
    '................',
    '................',
    '................',
    '......PPPP......',
    '.....PPPPPP.....',
    '..PPPPWPPWPPPP..',
    '.PPPPPEPPEPPPPP.',
    'PPPPPPPPPPPPPPPP',
    'PPP.PP.pp.PP.PPP',
    'PP.....pp.....PP',
    'P..............P',
    '................'
  ]];
  A.morcegoPal = { P: '#b46bff', p: '#ffd04a', W: '#ffffff', E: '#1a1030' };

  // ---------------------------------------------------------------- itens
  A.gem = [[
    '..CCCC..',
    '.CWCCCC.',
    'CWCCCCcC',
    'CCCCCCcC',
    '.CCCCcC.',
    '..CCcC..',
    '...CC...',
    '........'
  ], [
    '..CCCC..',
    '.CCWCCC.',
    'CCWCCCcC',
    'CCCCCCcC',
    '.CCCCcC.',
    '..CCcC..',
    '...CC...',
    '........'
  ]];
  A.gemPal = { C: '#5af0dc', c: '#1f9f9a', W: '#ffffff' };
  A.heart = [[
    '.RR.RR..',
    'RWRRRRR.',
    'RRRRRRR.',
    'RRRRRRr.',
    '.RRRRr..',
    '..RRr...',
    '...r....',
    '........'
  ]];
  A.heartPal = { R: '#ff5c7a', r: '#b8304e', W: '#ffffff' };
  A.orb = [[
    '...YYYY...',
    '..YWWYYY..',
    '.YWYYYYOY.',
    'YYYYOOYYOY',
    'YYYOWWOYYY',
    'YYYOWWOYYY',
    'YOYYOOYYYY',
    '.YOYYYYOY.',
    '..YYOOYY..',
    '...YYYY...'
  ], [
    '...OOOO...',
    '..OYYYYO..',
    '.OYWWYYYO.',
    'OYWYYYYYYO',
    'OYYYWWYYYO',
    'OYYYWWYYYO',
    'OYYYYYYYYO',
    '.OYYYYYYO.',
    '..OYYYYO..',
    '...OOOO...'
  ]];
  A.orbPal = { Y: '#ffd04a', O: '#ff8a2a', W: '#ffffff' };
  A.spark = [[
    '..YY....',
    '.YWWYY..',
    'YWWWWYYO',
    '.YWWYY..',
    '..YY....',
    '........'
  ], [
    '...Y....',
    '.YYWY...',
    'OYWWWYYY',
    '.YYWY...',
    '...Y....',
    '........'
  ]];
  A.sparkPal = A.orbPal;

  A.spring = [[
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '.KKKKKKKKKKKKKK.',
    '.KPPPPPPPPPPPPK.',
    '.KKKKKKKKKKKKKK.',
    '....KWWWWWWK....',
    '.....KWWWWK.....',
    '....KWWWWWWK....',
    '..KKKKKKKKKKKK..',
    '..KGGGGGGGGGGK..'
  ], [
    '................',
    '................',
    '................',
    '................',
    '.KKKKKKKKKKKKKK.',
    '.KPPPPPPPPPPPPK.',
    '.KKKKKKKKKKKKKK.',
    '.....KWWWWK.....',
    '....KWWWWWWK....',
    '.....KWWWWK.....',
    '....KWWWWWWK....',
    '.....KWWWWK.....',
    '....KWWWWWWK....',
    '.....KWWWWK.....',
    '..KKKKKKKKKKKK..',
    '..KGGGGGGGGGGK..'
  ]];
  A.springPal = { K: '#1a1030', P: '#ff5cc8', W: '#c9c3de', G: '#6b6480' };

  A.flag = [[
    'K...............',
    'KRRRR...........',
    'KRRRRRR.........',
    'KRRRRRRRR.......',
    'KRRRRRR.........',
    'KRRRR...........',
    'K...............'
  ], [
    'K...............',
    'KGGGG...........',
    'KGGGGGG.........',
    'KGGGGGGGG.......',
    'KGGGGGG.........',
    'KGGGG...........',
    'K...............'
  ]];
  A.flagPal = { K: '#c9c3de', R: '#6b6480', G: '#7cff6b' };

  A.stal = [[
    'KCCCCCCCCK..',
    '.KCCWCCCK...',
    '.KCWCCCCK...',
    '..KCCCCK....',
    '..KCCCcK....',
    '..KCCCcK....',
    '...KCcK.....',
    '...KCcK.....',
    '...KCcK.....',
    '....KK......',
    '....K.......',
    '............'
  ]];
  A.stalPal = { K: '#2a1f4a', C: '#a58bff', c: '#6b52c9', W: '#ffffff' };
  A.rock = [[
    '...KKKKK....',
    '..KSSSSSK...',
    '.KSSWSSSsK..',
    'KSSWSSSSssK.',
    'KSSSSSSSssK.',
    'KSSSSSSsssK.',
    'KsSSSSSsssK.',
    '.KssSsssssK.',
    '..KsssssK...',
    '...KKKKK....',
    '............',
    '............'
  ]];
  A.rockPal = { K: '#1a1030', S: '#a58bff', s: '#5d48a8', W: '#ffffff' };

  // ---------------------------------------------------------------- chefes
  A.besouro = [[
    '................................',
    '..........KKKKKKKKKKKK..........',
    '.......KKKCCCCCCCCCCCCKKK.......',
    '.....KKCCCCWWCCCCCCCCCCCCKK.....',
    '....KCCCCCWCCCCCCKCCCCCCCCCK....',
    '...KCCCCCCCCCCCCCKCCCCCCCCCCK...',
    '..KCCCCCCCCCCCCCCKCCCCCCCCCCCK..',
    '..KCCCCCCCCCCCCCCKCCCCCCCCCCcK..',
    '.KCCCCCCCCCCCCCCCKCCCCCCCCCCccK.',
    '.KcCCCCCCCCCCCCCCKCCCCCCCCCcccK.',
    '.KccCCCCCCCCCCCCCKCCCCCCCCccccK.',
    '.KKKKKKKKKKKKKKKKKKKKKKKKKKKKKK.',
    'KHHHHHHHHHHHHHHHHHHHHHHHHHHHHHK.',
    'KHHRRHHHHHHHHHHHHHHHHHHHHHHHHK..',
    'KHHRWHHHHHHHHHHHHHHHHHHHHHHHK...',
    '.KHHHHHHHHHHHHHHHHHHHHHHHHHK....',
    '.KJJHHHHHHHHHHHHHHHHHHHHHKK.....',
    '..KJJKKKKKKKKKKKKKKKKKKKK.......',
    '...K..K...K...K...K...K.........',
    '..K..K...K...K...K...K..........',
    '..K..K...K...K...K...K..........',
    '.K..K...K...K...K...K...........',
    '................................',
    '................................'
  ], [
    '................................',
    '..........KKKKKKKKKKKK..........',
    '.......KKKCCCCCCCCCCCCKKK.......',
    '.....KKCCCCWWCCCCCCCCCCCCKK.....',
    '....KCCCCCWCCCCCCKCCCCCCCCCK....',
    '...KCCCCCCCCCCCCCKCCCCCCCCCCK...',
    '..KCCCCCCCCCCCCCCKCCCCCCCCCCCK..',
    '..KCCCCCCCCCCCCCCKCCCCCCCCCCcK..',
    '.KCCCCCCCCCCCCCCCKCCCCCCCCCCccK.',
    '.KcCCCCCCCCCCCCCCKCCCCCCCCCcccK.',
    '.KccCCCCCCCCCCCCCKCCCCCCCCccccK.',
    '.KKKKKKKKKKKKKKKKKKKKKKKKKKKKKK.',
    'KHHHHHHHHHHHHHHHHHHHHHHHHHHHHHK.',
    'KHHRRHHHHHHHHHHHHHHHHHHHHHHHHK..',
    'KHHRWHHHHHHHHHHHHHHHHHHHHHHHK...',
    '.KHHHHHHHHHHHHHHHHHHHHHHHHHK....',
    '.KJJHHHHHHHHHHHHHHHHHHHHHKK.....',
    '..KJJKKKKKKKKKKKKKKKKKKKK.......',
    '....K..K...K...K...K...K........',
    '....K...K...K...K...K...K.......',
    '...K....K...K...K...K...K.......',
    '...K.....K...K...K...K...K......',
    '................................',
    '................................'
  ]];
  A.besouroPal = { K: '#1a1030', C: '#a58bff', c: '#6b52c9', W: '#ffffff', H: '#5d48a8', R: '#ff5c7a', J: '#ffd04a' };

  A.nucleo = [[
    '..........KKKKKKKKKKKK..........',
    '........KKNNNNNNNNNNNNKK........',
    '......KKNNNNNNNNNNNNNNNNKK......',
    '.....KNNNNWWNNNNNNNNNNNNNNK.....',
    '....KNNNNWWNNNNNNNNNNNNNNNNK....',
    '...KNNNNNNNNNNNNNNNNNNNNNNNNK...',
    '..KNNNNNNNNNNNNNNNNNNNNNNNNNNK..',
    '..KNNNNNKKKKKNNNNNNKKKKKNNNNNK..',
    '.KNNNNNKYYYYYKNNNNKYYYYYKNNNNNK.',
    '.KNNNNNKYYWWYKNNNNKYYWWYKNNNNNK.',
    '.KNNNNNKYYWWYKNNNNKYYWWYKNNNNNK.',
    '.KNNNNNNKYYYKNNNNNNKYYYKNNNNNNK.',
    '.KNNNNNNNKKKNNNNNNNNKKKNNNNNNNK.',
    '.KNNNNNNNNNNNNNNNNNNNNNNNNNNNNK.',
    '.KnNNNNNNNNNNNNNNNNNNNNNNNNNNnK.',
    '.KnNNNNNNNKKKKKKKKKKKNNNNNNNNnK.',
    '.KnnNNNNNNNKYYYYYYYKNNNNNNNNnnK.',
    '.KnnNNNNNNNNKKKKKKKNNNNNNNNNnnK.',
    '..KnnNNNNNNNNNNNNNNNNNNNNNNnnK..',
    '..KnnnNNNNNNNNNNNNNNNNNNNNnnnK..',
    '...KnnnNNNNNNNNNNNNNNNNNNnnnK...',
    '....KnnnnNNNNNNNNNNNNNNnnnnK....',
    '.....KnnnnnnNNNNNNNNnnnnnnK.....',
    '......KKnnnnnnnnnnnnnnnnKK......',
    '........KKnnnnnnnnnnnnKK........',
    '..........KKKKKKKKKKKK..........',
    '.......Y....Y....Y....Y.........',
    '......Y....Y....Y....Y..........',
    '.......Y....Y....Y....Y.........',
    '........Y....Y....Y....Y........',
    '................................',
    '................................'
  ]];
  A.nucleoPal = { K: '#0a0820', N: '#3f6bff', n: '#1f3aa8', W: '#ffffff', Y: '#fff36b' };
  // segundo quadro: raios embaixo deslocados
  const f2 = A.nucleo[0].slice();
  f2[26] = '........Y....Y....Y....Y........';
  f2[27] = '.......Y....Y....Y....Y.........';
  f2[28] = '........Y....Y....Y....Y........';
  f2[29] = '.......Y....Y....Y....Y.........';
  A.nucleo.push(f2);

  // ---------------------------------------------------------------- temas (cores)
  A.themes = {
    vale: { sky: ['#1b0f3a', '#5a2a8a', '#ff7ab8'], ground: '#3a2a6a', groundDark: '#241a48', top: '#7cff6b', topDark: '#3fb83a', brick: '#ff5cc8', far: '#2d1b5e', near: '#3b2470', stars: true },
    cidade: { sky: ['#07061a', '#1a1450', '#7a2a9a'], ground: '#2a2550', groundDark: '#1a1638', top: '#5af0dc', topDark: '#1f9f9a', brick: '#ff5cc8', far: '#141033', near: '#221b4d', city: true, stars: true },
    ceu: { sky: ['#0a1a4a', '#2a5ab8', '#8ad8ff'], ground: '#2a3a7a', groundDark: '#1a2550', top: '#fff36b', topDark: '#c9a82a', brick: '#5af0dc', far: '#6a9adf', near: '#9ac8ff', clouds: true },
    caverna: { sky: ['#05030f', '#140c2e', '#241548'], ground: '#2a1f4a', groundDark: '#170f30', top: '#a58bff', topDark: '#6b52c9', brick: '#5af0dc', far: '#120a28', near: '#1c1238', crystals: true },
    fortaleza: { sky: ['#120408', '#3a0a14', '#a8301c'], ground: '#3a2430', groundDark: '#22121c', top: '#ff8a2a', topDark: '#b8481c', brick: '#ffd04a', far: '#2a0a12', near: '#3a1018', towers: true, embers: true },
    tempestade: { sky: ['#03040f', '#0e1638', '#2a2a6a'], ground: '#232a4a', groundDark: '#141a30', top: '#3f6bff', topDark: '#1f3aa8', brick: '#fff36b', far: '#0c1230', near: '#161e44', towers: true, stars: true, rain: true }
  };
})();
