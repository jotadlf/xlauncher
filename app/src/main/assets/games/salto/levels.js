/*
 * Fases do Salto Neon (14 linhas; linhas 12 e 13 são o chão).
 * Legenda:
 *  ' ' vazio   '#' chão     '=' tijolo   '*' bloco-prêmio (gema)   '!' bloco de faísca (poder)
 *  'o' gema    'h' coração  'e' gosma (pisável)  's' espinho (não pisável)  'b' morcego (pisável)
 *  '^' espinhos no chão     '-' plataforma (atravessa por baixo)    'v' plataforma que cai
 *  'j' mola    'm' plataforma móvel (3 blocos, começa aqui)          'c' bandeira de retorno
 *  'L' lava    'V' estalactite (cai quando você passa)               'P' início   'F' portal
 *  'A' início da arena do chefe (coluna)                              'K' chefe
 */
(function () {
  const H = 14;
  function mk(w) {
    const g = [];
    for (let y = 0; y < H; y++) g.push(new Array(w).fill(' '));
    for (let x = 0; x < w; x++) { g[12][x] = '#'; g[13][x] = '#'; }
    return g;
  }
  const gap = (g, a, b) => { for (let x = a; x <= b; x++) { g[12][x] = ' '; g[13][x] = ' '; } };
  const lava = (g, a, b) => { for (let x = a; x <= b; x++) { g[12][x] = ' '; g[13][x] = 'L'; } };
  const put = (g, y, x, c) => { g[y][x] = c; };
  const row = (g, y, a, b, c) => { for (let x = a; x <= b; x++) g[y][x] = c; };
  const col = (g, x, top) => { for (let y = top; y < H; y++) g[y][x] = '#'; };
  const block = (g, x0, x1, top) => { for (let x = x0; x <= x1; x++) col(g, x, top); };
  const stairs = (g, x0, n) => { for (let i = 0; i < n; i++) for (let y = 12 - (i + 1); y < 12; y++) g[y][x0 + i] = '#'; };
  const ceil = (g, a, b, h) => { for (let x = a; x <= b; x++) for (let y = 0; y <= h; y++) g[y][x] = '#'; };
  const done = g => g.map(r => r.join(''));

  const L = [];

  // ---------------- 1. Vale das Luzes (aprender)
  let g = mk(130);
  put(g, 11, 2, 'P');
  row(g, 10, 7, 9, 'o');
  put(g, 8, 13, '*'); put(g, 8, 14, '='); put(g, 8, 15, '*'); put(g, 8, 16, '=');
  put(g, 11, 22, 'e');
  row(g, 9, 28, 33, '='); row(g, 8, 29, 32, 'o');
  put(g, 11, 36, 'e');
  gap(g, 41, 43); row(g, 9, 41, 43, 'o');
  col(g, 48, 10); col(g, 49, 10);
  put(g, 6, 48, 'h');
  put(g, 11, 55, 'e'); put(g, 11, 59, 'e');
  row(g, 8, 62, 66, '='); put(g, 8, 64, '*'); row(g, 7, 63, 65, 'o');
  put(g, 11, 70, '^'); put(g, 11, 71, '^');
  gap(g, 78, 80); row(g, 8, 77, 81, 'o');
  put(g, 11, 86, 'e');
  row(g, 9, 90, 94, '='); put(g, 9, 92, '*'); row(g, 8, 90, 91, 'o'); row(g, 8, 93, 94, 'o');
  put(g, 11, 98, 'e'); put(g, 11, 101, 'e');
  stairs(g, 108, 4);
  row(g, 7, 108, 111, 'o');
  block(g, 112, 115, 8);
  put(g, 11, 124, 'F');
  L.push({ name: 'Vale das Luzes', theme: 'vale', rows: done(g) });

  // ---------------- 2. Cidade Neon (pulos e espinhos)
  g = mk(170);
  put(g, 11, 2, 'P');
  row(g, 10, 6, 8, 'o');
  put(g, 8, 12, '='); put(g, 8, 13, '*'); put(g, 8, 14, '='); put(g, 8, 15, '*'); put(g, 8, 16, '=');
  put(g, 11, 19, 's');
  gap(g, 24, 26);
  col(g, 31, 10); col(g, 32, 10); put(g, 9, 31, 'o'); put(g, 9, 32, 'o');
  gap(g, 35, 37);
  put(g, 11, 41, 'e'); put(g, 11, 45, 'e');
  row(g, 9, 48, 51, '='); row(g, 6, 53, 56, '='); row(g, 5, 53, 56, 'o'); put(g, 8, 50, 'h');
  put(g, 11, 52, 's');
  row(g, 11, 58, 60, '^');
  gap(g, 66, 69); row(g, 9, 67, 68, '='); row(g, 8, 67, 68, 'o');
  put(g, 11, 74, 'e'); put(g, 11, 77, 's'); put(g, 11, 80, 'e');
  stairs(g, 84, 3); row(g, 8, 84, 86, 'o');
  put(g, 11, 83, 'c');
  gap(g, 87, 90); col(g, 91, 9); col(g, 92, 9);
  gap(g, 93, 96); row(g, 9, 94, 95, '=');
  put(g, 8, 94, '*');
  put(g, 11, 101, 'e'); put(g, 11, 104, 'e'); put(g, 11, 107, 'e');
  row(g, 8, 110, 116, '='); put(g, 8, 113, '*'); row(g, 7, 110, 112, 'o'); row(g, 7, 114, 116, 'o');
  row(g, 11, 112, 114, '^');
  gap(g, 121, 124); row(g, 10, 121, 124, 'o');
  put(g, 11, 128, 's'); put(g, 11, 133, 's');
  row(g, 9, 137, 141, '='); put(g, 8, 139, 'h');
  put(g, 11, 139, 'e');
  stairs(g, 146, 5);
  block(g, 151, 154, 7);
  row(g, 6, 151, 154, 'o');
  put(g, 11, 163, 'F');
  L.push({ name: 'Cidade Neon', theme: 'cidade', rows: done(g) });

  // ---------------- 3. Céu Elétrico (plataformas sobre o abismo)
  g = mk(200);
  put(g, 11, 2, 'P');
  put(g, 8, 8, '*'); put(g, 8, 9, '='); put(g, 8, 10, '*');
  put(g, 11, 14, 'e'); put(g, 11, 17, 's');
  gap(g, 22, 60);
  row(g, 11, 25, 27, '#'); row(g, 10, 30, 32, '='); row(g, 9, 30, 32, 'o');
  row(g, 9, 35, 37, '='); put(g, 8, 36, 'h');
  row(g, 10, 40, 42, '='); put(g, 9, 41, 'e');
  row(g, 9, 45, 47, '='); row(g, 8, 45, 47, 'o');
  row(g, 10, 50, 52, '=');
  row(g, 11, 55, 58, '#'); put(g, 10, 57, 's');
  put(g, 11, 64, 'e'); put(g, 11, 67, 'e'); put(g, 11, 70, 's');
  put(g, 11, 62, 'c');
  row(g, 11, 73, 76, '^');
  row(g, 8, 72, 77, '='); put(g, 8, 74, '*'); put(g, 8, 75, '*');
  gap(g, 82, 85); col(g, 86, 9); col(g, 87, 9); gap(g, 88, 91);
  row(g, 8, 86, 87, 'o');
  put(g, 11, 95, 'e'); put(g, 11, 97, 'e'); put(g, 11, 99, 'e'); put(g, 11, 102, 's');
  stairs(g, 106, 4);
  gap(g, 110, 140);
  row(g, 8, 111, 113, '='); row(g, 7, 111, 113, 'o');
  row(g, 9, 116, 117, '=');
  row(g, 8, 120, 122, '='); put(g, 7, 121, 's');
  row(g, 9, 125, 126, '='); put(g, 8, 125, 'h');
  row(g, 10, 129, 131, '='); row(g, 9, 129, 131, 'o');
  row(g, 9, 134, 135, '=');
  row(g, 10, 138, 139, '=');
  put(g, 11, 145, 'e'); put(g, 11, 148, 's'); put(g, 11, 151, 'e');
  row(g, 9, 154, 160, '='); put(g, 9, 157, '*'); row(g, 11, 155, 159, '^');
  gap(g, 164, 167);
  put(g, 11, 171, 's'); put(g, 11, 174, 'e'); put(g, 11, 177, 's');
  stairs(g, 182, 5);
  row(g, 6, 182, 186, 'o');
  block(g, 187, 189, 7);
  put(g, 11, 195, 'F');
  L.push({ name: 'Céu Elétrico', theme: 'ceu', rows: done(g) });

  // ---------------- 4. Caverna de Cristal (faísca, morcegos, plataformas que caem)
  g = mk(184);
  ceil(g, 0, 183, 1);
  put(g, 11, 2, 'P');
  row(g, 10, 6, 8, 'o');
  put(g, 8, 12, '*'); put(g, 8, 13, '='); put(g, 8, 14, '!'); put(g, 8, 15, '=');
  put(g, 11, 20, 'e');
  put(g, 2, 25, 'V'); put(g, 2, 28, 'V');
  gap(g, 31, 34); put(g, 10, 32, 'v'); put(g, 10, 33, 'v');
  put(g, 8, 39, 'b');
  put(g, 11, 43, 's');
  row(g, 9, 46, 50, '-'); row(g, 8, 47, 49, 'o');
  block(g, 54, 55, 9);
  gap(g, 56, 61); put(g, 10, 57, 'm');
  put(g, 11, 64, 'c');
  put(g, 11, 68, 'e'); put(g, 11, 71, 'e'); put(g, 2, 70, 'V');
  stairs(g, 76, 3);
  row(g, 8, 82, 86, '-'); row(g, 7, 82, 86, 'o');
  gap(g, 88, 92); put(g, 10, 89, 'v'); put(g, 9, 91, 'v');
  put(g, 7, 96, 'b'); put(g, 9, 100, 'b');
  row(g, 11, 103, 105, '^'); row(g, 8, 102, 106, '='); put(g, 8, 104, '*');
  put(g, 11, 110, 's'); put(g, 11, 113, 'e');
  put(g, 11, 118, 'j'); row(g, 4, 117, 119, 'o');
  block(g, 121, 122, 6);
  put(g, 5, 121, 'h');
  gap(g, 128, 132); put(g, 10, 129, 'v'); put(g, 10, 131, 'v');
  put(g, 11, 136, 'e'); put(g, 11, 139, 'e'); put(g, 11, 142, 's');
  put(g, 11, 146, 'c');
  row(g, 8, 150, 154, '='); put(g, 8, 152, '*'); put(g, 8, 150, '!');
  put(g, 2, 158, 'V'); put(g, 2, 161, 'V'); put(g, 8, 160, 'b');
  gap(g, 165, 168); row(g, 10, 166, 167, '-'); row(g, 9, 166, 167, 'o');
  put(g, 11, 177, 'F');
  L.push({ name: 'Caverna de Cristal', theme: 'caverna', rows: done(g) });

  // ---------------- 5. Toca do Besouro (chefe)
  g = mk(112);
  ceil(g, 0, 111, 1);
  put(g, 11, 2, 'P');
  row(g, 10, 6, 9, 'o');
  put(g, 11, 14, 'e'); put(g, 11, 18, 'e');
  put(g, 8, 22, '!'); put(g, 8, 23, '='); put(g, 8, 24, '*');
  gap(g, 30, 33); put(g, 10, 31, 'v'); put(g, 10, 32, 'v');
  put(g, 8, 38, 'b'); put(g, 2, 42, 'V');
  put(g, 11, 46, 's');
  put(g, 11, 52, 'c');
  row(g, 9, 56, 58, '-'); put(g, 8, 57, 'h');
  put(g, 8, 62, '!'); row(g, 8, 63, 64, '=');
  put(g, 11, 68, 'h');
  put(g, 11, 76, 'A');
  block(g, 111, 111, 0);
  row(g, 8, 84, 87, '-'); row(g, 8, 99, 102, '-');
  put(g, 10, 104, 'K');
  put(g, 11, 93, 'F');
  L.push({ name: 'Toca do Besouro', theme: 'caverna', boss: 1, rows: done(g) });

  // ---------------- 6. Fortaleza de Brasa (lava e plataformas móveis)
  g = mk(196);
  put(g, 11, 2, 'P');
  row(g, 10, 6, 8, 'o');
  put(g, 8, 11, '!'); put(g, 8, 12, '='); put(g, 8, 13, '*'); put(g, 8, 14, '=');
  put(g, 11, 19, 's');
  lava(g, 24, 27); row(g, 9, 25, 26, 'o');
  put(g, 11, 32, 'e'); put(g, 11, 35, 's');
  lava(g, 40, 48); put(g, 10, 41, 'm');
  block(g, 49, 50, 10);
  put(g, 7, 54, 'b');
  put(g, 11, 58, '^'); put(g, 11, 59, '^');
  row(g, 8, 57, 60, '='); put(g, 8, 58, '*');
  put(g, 11, 64, 'c');
  lava(g, 68, 72); put(g, 10, 69, 'v'); put(g, 10, 71, 'v');
  put(g, 11, 77, 's'); put(g, 11, 80, 'e'); put(g, 11, 83, 's');
  stairs(g, 86, 3);
  lava(g, 89, 99); put(g, 9, 90, 'm'); row(g, 8, 94, 95, '-'); put(g, 7, 94, 'h');
  block(g, 100, 101, 9);
  put(g, 6, 105, 'b'); put(g, 8, 109, 'b');
  put(g, 11, 112, 'j'); row(g, 3, 111, 113, 'o');
  block(g, 115, 116, 6);
  lava(g, 117, 122); put(g, 10, 118, 'v'); put(g, 10, 120, 'v');
  put(g, 11, 126, 'c');
  row(g, 8, 130, 136, '='); put(g, 8, 133, '!'); row(g, 11, 132, 134, '^');
  put(g, 11, 140, 's'); put(g, 11, 143, 's'); put(g, 11, 146, 'e');
  lava(g, 150, 158); put(g, 10, 150, 'm'); put(g, 8, 155, 'b');
  block(g, 159, 160, 10);
  stairs(g, 166, 4);
  block(g, 170, 172, 8); row(g, 7, 170, 172, 'o');
  put(g, 11, 186, 'F');
  L.push({ name: 'Fortaleza de Brasa', theme: 'fortaleza', rows: done(g) });

  // ---------------- 7. Ponte das Faíscas (molas e plataformas que caem)
  g = mk(204);
  put(g, 11, 2, 'P');
  put(g, 8, 8, '!'); put(g, 8, 9, '*');
  lava(g, 14, 40);
  row(g, 11, 17, 18, '#'); put(g, 10, 21, 'v'); put(g, 10, 22, 'v');
  put(g, 9, 26, 'v'); put(g, 9, 27, 'v'); row(g, 8, 26, 27, 'o');
  row(g, 11, 31, 32, '#'); put(g, 11, 31, 'j'); row(g, 4, 30, 33, 'o');
  put(g, 10, 36, 'v'); put(g, 10, 38, 'v');
  put(g, 11, 44, 'e'); put(g, 11, 47, 's');
  put(g, 11, 50, 'c');
  lava(g, 54, 70); put(g, 10, 55, 'm'); put(g, 7, 60, 'b'); put(g, 10, 64, 'm');
  block(g, 71, 72, 10);
  put(g, 11, 76, 'e'); put(g, 11, 78, 'e'); put(g, 11, 80, 'e');
  row(g, 8, 76, 80, '='); put(g, 8, 78, '*');
  lava(g, 84, 104);
  row(g, 11, 86, 86, '#'); put(g, 11, 86, 'j');
  row(g, 6, 89, 91, '-'); row(g, 5, 89, 91, 'o');
  put(g, 9, 94, 'v'); put(g, 9, 96, 'v'); put(g, 10, 99, 'v'); put(g, 10, 101, 'v');
  put(g, 11, 108, 'c'); put(g, 10, 112, 'h');
  put(g, 11, 115, 's'); put(g, 11, 118, 's');
  lava(g, 122, 140); put(g, 10, 123, 'm'); put(g, 9, 131, 'm'); put(g, 6, 128, 'b'); put(g, 8, 136, 'b');
  block(g, 141, 142, 10);
  row(g, 11, 146, 150, '^'); row(g, 8, 145, 151, '-'); row(g, 7, 146, 150, 'o');
  put(g, 11, 155, 'e'); put(g, 11, 158, 's');
  put(g, 11, 162, 'c');
  lava(g, 166, 182); put(g, 10, 167, 'v'); put(g, 9, 169, 'v'); put(g, 8, 171, 'v');
  put(g, 9, 174, 'v'); put(g, 10, 177, 'v'); put(g, 10, 180, 'v');
  stairs(g, 186, 4);
  put(g, 11, 196, 'F');
  L.push({ name: 'Ponte das Faíscas', theme: 'fortaleza', rows: done(g) });

  // ---------------- 8. Torre da Tempestade (chefe final)
  g = mk(118);
  put(g, 11, 2, 'P');
  put(g, 8, 7, '!'); put(g, 8, 8, '*'); put(g, 8, 9, '!');
  put(g, 11, 14, 's'); put(g, 11, 17, 'e');
  lava(g, 22, 30); put(g, 10, 23, 'm');
  put(g, 7, 34, 'b'); put(g, 9, 38, 'b');
  put(g, 11, 42, 'e'); put(g, 11, 45, 's'); put(g, 11, 48, 'e');
  put(g, 11, 54, 'c');
  put(g, 8, 58, '!'); put(g, 11, 62, 'h'); put(g, 11, 64, 'h');
  put(g, 11, 80, 'A');
  block(g, 117, 117, 0);
  row(g, 8, 87, 90, '-'); row(g, 8, 104, 107, '-');
  put(g, 4, 100, 'K');
  put(g, 11, 99, 'F');
  L.push({ name: 'Torre da Tempestade', theme: 'tempestade', boss: 2, rows: done(g) });

  window.SALTO_LEVELS = L;
})();
