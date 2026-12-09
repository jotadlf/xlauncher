# Gera as fases do Salto Neon (14 linhas). Legenda:
# ' ' vazio  '#' chão  '=' tijolo  '*' bloco-prêmio  'o' gema  'h' coração
# 'e' gosma (pisável)  's' espinho (não pisável)  '^' espinhos no chão  'P' início  'F' portal
H = 14
def new(w):
    g = [[' '] * w for _ in range(H)]
    for x in range(w):
        g[12][x] = '#'; g[13][x] = '#'
    return g
def gap(g, a, b):
    for x in range(a, b + 1):
        g[12][x] = ' '; g[13][x] = ' '
def put(g, y, x, c): g[y][x] = c
def row(g, y, a, b, c):
    for x in range(a, b + 1): g[y][x] = c
def col(g, x, top):  # pilar de chão do topo 'top' até o fundo
    for y in range(top, 14): g[y][x] = '#'
def stairs(g, x0, n, up=True):
    for i in range(n):
        x = x0 + i if up else x0 + i
        h = i + 1 if up else n - i
        for y in range(12 - h, 12): g[y][x] = '#'

# ---------------- Fase 1: Vale das Luzes (aprender)
g = new(130)
put(g, 11, 2, 'P')
row(g, 10, 7, 9, 'o')
put(g, 8, 13, '*'); put(g, 8, 14, '='); put(g, 8, 15, '*'); put(g, 8, 16, '=')
put(g, 11, 22, 'e')
row(g, 9, 28, 33, '='); row(g, 8, 29, 32, 'o')
put(g, 11, 36, 'e')
gap(g, 41, 43); row(g, 9, 41, 43, 'o')
col(g, 48, 10); col(g, 49, 10)
put(g, 6, 48, 'h')
put(g, 11, 55, 'e'); put(g, 11, 59, 'e')
row(g, 8, 62, 66, '='); put(g, 8, 64, '*'); row(g, 7, 62, 66, ' '); row(g, 7, 63, 65, 'o')
put(g, 11, 70, '^'); put(g, 11, 71, '^')
gap(g, 78, 80); row(g, 8, 77, 81, 'o')
put(g, 11, 86, 'e')
row(g, 9, 90, 94, '='); put(g, 9, 92, '*'); row(g, 8, 90, 94, 'o'); put(g, 8, 92, ' ')
put(g, 11, 98, 'e'); put(g, 11, 101, 'e')
stairs(g, 108, 4)
row(g, 7, 108, 111, 'o')
for x in range(112, 116):
    for y in range(8, 12): g[y][x] = '#'
put(g, 11, 124, 'F')
L1 = g

# ---------------- Fase 2: Cidade Neon (pulos e espinhos)
g = new(170)
put(g, 11, 2, 'P')
row(g, 10, 6, 8, 'o')
put(g, 8, 12, '='); put(g, 8, 13, '*'); put(g, 8, 14, '='); put(g, 8, 15, '*'); put(g, 8, 16, '=')
put(g, 11, 19, 's')
gap(g, 24, 26)
col(g, 31, 10); col(g, 32, 10); put(g, 9, 31, 'o'); put(g, 9, 32, 'o')
gap(g, 35, 37)
put(g, 11, 41, 'e'); put(g, 11, 45, 'e')
row(g, 9, 48, 51, '='); row(g, 6, 53, 56, '='); row(g, 5, 53, 56, 'o'); put(g, 8, 50, 'h')
put(g, 11, 52, 's')
row(g, 11, 58, 60, '^')
gap(g, 66, 69); row(g, 9, 67, 68, '='); row(g, 8, 67, 68, 'o')
put(g, 11, 74, 'e'); put(g, 11, 77, 's'); put(g, 11, 80, 'e')
stairs(g, 84, 3); row(g, 8, 84, 86, 'o')
gap(g, 87, 90); col(g, 91, 9); col(g, 92, 9)
gap(g, 93, 96); row(g, 9, 94, 95, '=')
put(g, 8, 94, '*')
put(g, 11, 101, 'e'); put(g, 11, 104, 'e'); put(g, 11, 107, 'e')
row(g, 8, 110, 116, '='); put(g, 8, 113, '*'); row(g, 7, 110, 112, 'o'); row(g, 7, 114, 116, 'o')
row(g, 11, 112, 114, '^')
gap(g, 121, 124); row(g, 10, 121, 124, 'o')
put(g, 11, 128, 's'); put(g, 11, 133, 's')
row(g, 9, 137, 141, '='); put(g, 8, 139, 'h')
put(g, 11, 139, 'e')
stairs(g, 146, 5)
for x in range(151, 155):
    for y in range(7, 12): g[y][x] = '#'
row(g, 6, 151, 154, 'o')
put(g, 11, 163, 'F')
L2 = g

# ---------------- Fase 3: Céu Elétrico (plataformas sobre abismo)
g = new(200)
put(g, 11, 2, 'P')
put(g, 8, 8, '*'); put(g, 8, 9, '='); put(g, 8, 10, '*')
put(g, 11, 14, 'e'); put(g, 11, 17, 's')
gap(g, 22, 60)
row(g, 11, 25, 27, '#'); row(g, 10, 30, 32, '='); row(g, 9, 30, 32, 'o')
row(g, 9, 35, 37, '='); put(g, 8, 36, 'h')
row(g, 10, 40, 42, '='); put(g, 9, 41, 'e')
row(g, 9, 45, 47, '='); row(g, 8, 45, 47, 'o')
row(g, 10, 50, 52, '=')
row(g, 11, 55, 58, '#'); put(g, 10, 57, 's')
put(g, 11, 64, 'e'); put(g, 11, 67, 'e'); put(g, 11, 70, 's')
row(g, 11, 73, 76, '^')
row(g, 8, 72, 77, '='); put(g, 8, 74, '*'); put(g, 8, 75, '*')
gap(g, 82, 85); col(g, 86, 9); col(g, 87, 9); gap(g, 88, 91)
row(g, 8, 86, 87, 'o')
put(g, 11, 95, 'e'); put(g, 11, 97, 'e'); put(g, 11, 99, 'e'); put(g, 11, 102, 's')
stairs(g, 106, 4)
gap(g, 110, 140)
row(g, 8, 111, 113, '='); row(g, 7, 111, 113, 'o')
row(g, 9, 116, 117, '=')
row(g, 8, 120, 122, '='); put(g, 7, 121, 's')
row(g, 9, 125, 126, '='); put(g, 8, 125, 'h')
row(g, 10, 129, 131, '='); row(g, 9, 129, 131, 'o')
row(g, 9, 134, 135, '=')
row(g, 10, 138, 139, '=')
put(g, 11, 145, 'e'); put(g, 11, 148, 's'); put(g, 11, 151, 'e')
row(g, 9, 154, 160, '='); put(g, 9, 157, '*'); row(g, 11, 155, 159, '^')
gap(g, 164, 167)
put(g, 11, 171, 's'); put(g, 11, 174, 'e'); put(g, 11, 177, 's')
stairs(g, 182, 5)
row(g, 6, 182, 186, 'o')
for x in range(187, 190):
    for y in range(7, 12): g[y][x] = '#'
put(g, 11, 195, 'F')
L3 = g

# ---------------- checagens simples
def check(name, g):
    w = len(g[0])
    rows = [''.join(r) for r in g]
    assert all(len(r) == w for r in rows)
    # gaps no chão: nenhum maior que 4 sem plataforma no meio
    run = 0; worst = 0
    for x in range(w):
        surface = any(g[y][x] in '#=' for y in range(8, 14))
        run = 0 if surface else run + 1
        worst = max(worst, run)
    # inimigos precisam de chão embaixo
    for y in range(H):
        for x in range(w):
            if g[y][x] in 'es':
                assert y + 1 < H and g[y + 1][x] in '#=', (name, 'inimigo sem chão', x, y)
    gems = sum(r.count('o') for r in rows) + sum(r.count('*') for r in rows)
    print(name, 'largura', w, 'maior vão', worst, 'gemas', gems)
    return rows
out = []
for name, g in (('Vale das Luzes', L1), ('Cidade Neon', L2), ('Céu Elétrico', L3)):
    out.append((name, check(name, g)))

with open('/home/claude/xlauncher/app/src/main/java/com/atx/launcher/salto/Levels.kt', 'w') as f:
    f.write('package com.atx.launcher.salto\n\n')
    f.write('/** Fases geradas por tools/levels.py. Legenda no script. */\n')
    f.write('object Levels {\n    val names = listOf(%s)\n\n    val maps: List<List<String>> = listOf(\n' % ', '.join('"%s"' % n for n, _ in out))
    for i, (n, rows) in enumerate(out):
        f.write('        listOf(\n')
        for j, r in enumerate(rows):
            f.write('            "%s"%s\n' % (r, ',' if j < len(rows) - 1 else ''))
        f.write('        )%s\n' % (',' if i < len(out) - 1 else ''))
    f.write('    )\n}\n')
