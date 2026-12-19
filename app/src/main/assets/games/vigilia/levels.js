/*
 * Fases da Vigília Rubra. Cada fase tem largura e altura próprias.
 * Legenda:
 *  ' ' vazio   '#' pedra   'X' parede rachada (a corrente quebra)   '-' plataforma (atravessa por baixo)
 *  '^' espinhos   'l' lamparina (cristal ou coração)   'D' lamparina com adaga   'R' lamparina com runa
 *  'h' coração    'c' altar (volta aqui ao cair)       'H' fragmento de vida (+2 de vida máxima)
 *  'z' andarilho  'm' morcego   'k' cavaleiro   'a' sentinela (atira flechas)   'f' espectro
 *  'P' início     'A' início da arena (coluna)  'B' chefe   'E' porta de saída (abre ao vencer o chefe)
 */
(function () {
  function mk(w, h, c) {
    const g = [];
    for (let y = 0; y < h; y++) g.push(new Array(w).fill(c || ' '));
    return g;
  }
  const fill = (g, x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (g[y] && x >= 0 && x < g[0].length) g[y][x] = c === undefined ? '#' : c; };
  const carve = (g, x0, y0, x1, y1) => fill(g, x0, y0, x1, y1, ' ');
  const put = (g, y, x, c) => { g[y][x] = c; };
  const row = (g, y, a, b, c) => { for (let x = a; x <= b; x++) g[y][x] = c; };
  const done = g => g.map(r => r.join(''));
  const L = [];

  // ---------------- 1. Muralha (ao ar livre; chefe: Gárgula de Pedra)
  let g = mk(160, 15);
  fill(g, 0, 13, 159, 14);
  fill(g, 0, 0, 0, 14); fill(g, 159, 0, 159, 14);
  put(g, 12, 2, 'P');
  put(g, 12, 6, 'D');
  put(g, 12, 14, 'z'); put(g, 12, 20, 'z');
  fill(g, 24, 11, 27, 12); put(g, 10, 25, 'l');
  carve(g, 31, 13, 33, 14);
  fill(g, 38, 10, 40, 12); put(g, 9, 39, 'a');
  put(g, 7, 44, 'm'); put(g, 8, 50, 'm');
  put(g, 12, 47, 'l');
  fill(g, 55, 8, 55, 12, 'X'); fill(g, 55, 0, 55, 7); fill(g, 54, 0, 56, 3);
  put(g, 12, 58, 'h');
  put(g, 12, 62, 'c');
  row(g, 8, 66, 68, '-'); put(g, 7, 67, 'H');
  put(g, 12, 70, 'l'); put(g, 12, 72, 'z'); put(g, 12, 76, 'z');
  fill(g, 80, 11, 84, 12); fill(g, 82, 10, 84, 10);
  fill(g, 85, 10, 100, 12);
  put(g, 9, 95, 'a'); put(g, 6, 90, 'm'); put(g, 9, 88, 'l');
  put(g, 12, 104, '^'); put(g, 12, 105, '^');
  put(g, 12, 109, 'l'); put(g, 12, 112, 'k'); put(g, 12, 116, 'l');
  put(g, 12, 122, 'c');
  put(g, 12, 128, 'A');
  row(g, 9, 133, 136, '-'); row(g, 9, 150, 153, '-');
  put(g, 4, 152, 'B');
  put(g, 12, 156, 'E');
  L.push({ name: 'Muralha', theme: 'muralha', boss: 1, secret: true, rows: done(g) });

  // ---------------- 2. Capela Afundada (desce para a cripta; chefe: Sacerdote Afogado)
  g = mk(170, 24, '#');
  carve(g, 1, 3, 40, 11);
  put(g, 11, 3, 'P');
  put(g, 11, 8, 'l'); put(g, 11, 14, 'z'); put(g, 11, 19, 'z'); put(g, 11, 24, 'R');
  put(g, 6, 22, 'm'); put(g, 7, 30, 'm');
  fill(g, 28, 10, 30, 11); put(g, 9, 29, 'a');
  put(g, 11, 36, 'l');
  carve(g, 41, 3, 46, 20);
  row(g, 14, 41, 43, '-'); row(g, 18, 44, 46, '-');
  carve(g, 47, 13, 168, 20);
  put(g, 20, 50, 'l'); put(g, 20, 54, 'z');
  carve(g, 60, 21, 62, 23);
  put(g, 20, 66, 'z'); put(g, 16, 68, 'm'); put(g, 20, 70, 'l');
  fill(g, 75, 13, 75, 20, 'X');
  put(g, 20, 77, 'h');
  put(g, 20, 80, 'c');
  row(g, 16, 92, 94, '-');
  carve(g, 93, 8, 98, 11); row(g, 12, 93, 98, '-'); put(g, 11, 96, 'H');
  put(g, 20, 86, 'z'); put(g, 20, 100, 'k');
  fill(g, 104, 18, 107, 20); put(g, 17, 106, 'a');
  put(g, 20, 111, 'l'); put(g, 15, 114, 'm');
  put(g, 20, 118, '^'); put(g, 20, 119, '^');
  put(g, 20, 124, 'z'); put(g, 20, 128, 'k'); put(g, 20, 132, 'l');
  put(g, 20, 136, 'c');
  carve(g, 140, 6, 168, 20);
  put(g, 20, 140, 'A');
  row(g, 16, 146, 149, '-'); row(g, 16, 160, 163, '-');
  put(g, 20, 158, 'B');
  put(g, 20, 166, 'E');
  L.push({ name: 'Capela Afundada', theme: 'capela', boss: 2, secret: true, rows: done(g) });

  // ---------------- 3. Biblioteca (subida; chefe: Grimório Vivo)
  g = mk(120, 40, '#');
  carve(g, 1, 1, 117, 37);
  put(g, 37, 3, 'P');
  put(g, 37, 8, 'l'); put(g, 37, 13, 'z'); put(g, 37, 20, 'z'); put(g, 37, 26, 'l');
  put(g, 32, 18, 'm'); put(g, 30, 28, 'm');
  put(g, 37, 33, 'z'); put(g, 37, 36, 'D');
  row(g, 35, 40, 44, '-'); row(g, 32, 45, 48, '-');
  fill(g, 50, 29, 100, 30);
  fill(g, 101, 20, 117, 37);
  put(g, 28, 54, 'l'); put(g, 28, 58, 'c'); put(g, 28, 62, 'a'); put(g, 24, 66, 'f');
  put(g, 28, 68, 'z'); put(g, 28, 74, 'l');
  fill(g, 97, 23, 100, 23); fill(g, 97, 24, 97, 28, 'X'); put(g, 28, 99, 'H');
  row(g, 25, 72, 76, '-'); put(g, 24, 74, 'l');
  row(g, 21, 80, 84, '-'); put(g, 18, 82, 'm');
  row(g, 18, 77, 81, '-'); put(g, 16, 70, 'f');
  fill(g, 88, 15, 117, 16);
  put(g, 14, 89, 'c');
  put(g, 14, 92, 'A');
  row(g, 10, 96, 99, '-'); row(g, 10, 108, 111, '-');
  put(g, 6, 110, 'B');
  put(g, 14, 114, 'E');
  L.push({ name: 'Biblioteca', theme: 'biblioteca', boss: 3, needs: ['duplo'], secret: true, rows: done(g) });

  // ---------------- 4. Minas (túneis; chefe: Verme das Minas)
  g = mk(200, 18, '#');
  carve(g, 1, 2, 198, 14);
  put(g, 14, 3, 'P');
  put(g, 14, 7, 'l'); put(g, 14, 12, 'z'); put(g, 14, 18, 'z');
  fill(g, 22, 12, 25, 14); put(g, 11, 24, 'l');
  carve(g, 29, 15, 31, 17);
  put(g, 14, 38, 'k');
  row(g, 11, 42, 45, '-'); put(g, 10, 44, 'a');
  row(g, 14, 48, 50, '^');
  put(g, 8, 52, 'm'); put(g, 6, 56, 'm');
  fill(g, 60, 2, 60, 14, 'X');
  put(g, 14, 63, 'c');
  row(g, 11, 66, 67, '-'); row(g, 7, 69, 71, '-'); put(g, 6, 70, 'H');
  put(g, 14, 76, 'z'); put(g, 14, 80, 'z'); put(g, 14, 86, 'k'); put(g, 14, 83, 'R');
  carve(g, 90, 15, 92, 17);
  fill(g, 96, 12, 99, 14); fill(g, 100, 10, 104, 14); put(g, 9, 103, 'a');
  row(g, 14, 108, 112, '^'); row(g, 11, 109, 111, '-');
  put(g, 14, 118, 'k'); put(g, 14, 122, 'z'); put(g, 14, 125, 'l');
  put(g, 14, 130, 'c');
  put(g, 7, 136, 'm'); put(g, 9, 142, 'm');
  fill(g, 146, 11, 150, 14); put(g, 10, 149, 'a');
  carve(g, 153, 15, 155, 17);
  put(g, 14, 160, 'l'); put(g, 14, 162, 'h');
  put(g, 14, 168, 'A');
  put(g, 14, 184, 'B');
  put(g, 14, 195, 'E');
  L.push({ name: 'Minas', theme: 'minas', boss: 4, needs: ['duplo'], rows: done(g) });

  // ---------------- 5. Cume (ao ar livre; chefe final: Arauto Rubro)
  g = mk(180, 28);
  fill(g, 0, 25, 179, 27);
  fill(g, 0, 0, 0, 27); fill(g, 179, 0, 179, 27);
  put(g, 24, 3, 'P');
  put(g, 24, 8, 'l'); put(g, 24, 12, 'z');
  fill(g, 18, 22, 44, 27);
  put(g, 21, 22, 'l'); put(g, 18, 30, 'f'); put(g, 21, 34, 'k'); put(g, 21, 40, 'l');
  fill(g, 48, 18, 78, 27);
  put(g, 17, 50, 'c'); put(g, 17, 56, 'a'); put(g, 13, 60, 'f'); put(g, 17, 64, 'z'); put(g, 17, 70, 'D'); put(g, 12, 74, 'm');
  fill(g, 82, 15, 112, 27);
  put(g, 14, 86, 'l'); put(g, 14, 92, 'k'); put(g, 10, 95, 'f');
  row(g, 10, 96, 98, '-'); put(g, 9, 97, 'H');
  put(g, 14, 100, 'c'); put(g, 14, 104, 'a'); put(g, 14, 108, 'l');
  carve(g, 113, 13, 115, 27);
  fill(g, 116, 13, 140, 27);
  put(g, 12, 120, 'z'); put(g, 8, 124, 'f'); put(g, 12, 128, 'k'); put(g, 9, 132, 'm'); put(g, 12, 136, 'h');
  fill(g, 141, 11, 178, 27);
  put(g, 10, 142, 'c');
  put(g, 10, 146, 'A');
  row(g, 6, 152, 155, '-'); row(g, 6, 167, 170, '-');
  put(g, 10, 170, 'B');
  put(g, 10, 176, 'E');
  L.push({ name: 'Cume', theme: 'cume', boss: 5, needs: ['duplo'], secret: true, rows: done(g) });

  window.VIGILIA_LEVELS = L;
})();
