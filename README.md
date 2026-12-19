# XLauncher

Launcher minimalista para Android 5.0+. Abas **FAVORITOS · JOGOS · APPS**: jogos Android e PSP com capa, e apps escolhidos (YouTube, Prime Video…) em cards largos. Feito para controle (GameSir X5 Lite).

## Baixar
Aba **Releases** → `XLauncher.apk`.

## ROMs de PSP
`Armazenamento/ROMs` é lido automaticamente, em qualquer subpasta (inclusive uma pasta por jogo).
Formatos: ISO, CSO, ZSO, PBP, CHD. Só ficam de fora ISOs reconhecidos como PS1/PS2/Xbox. Problemas: START → Diagnóstico da leitura.
Outras pastas: START → Pastas de ROMs. ROM nova: **Y**.

## Capas e fundo
- Capa: imagem na pasta do jogo, `ROMs/covers/psp/Nome.png`, ou download da base libretro.
- Jogos Android: arte da página do app na Play Store. Trocar: `ROMs/covers/android/Nome do Jogo.png` e `ROMs/backgrounds/android/Nome do Jogo.png`.
- Fundo: `fanart`/`background` na pasta do jogo, ou screenshot da base libretro.

## Controle
| Botão | Ação |
|---|---|
| ◀ ▶ | Navegar |
| L2 R2 | Pular 8 |
| A | Jogar |
| B | Apagar jogo PSP / desinstalar jogo Android (com confirmação) |
| X | Marcar/desmarcar favorito (★) |
| L1 R1 | Trocar aba: JOGOS / FAVORITOS |
| Y | Reler pastas |
| ▲ | Menu superior: Apps · Opções |
| START | Opções completas |

## Aba APPS
Opções → Todos os apps → escolha o app → Adicionar aos APPS (ou aos JOGOS).

## Controle na tela
No emulador, aparece sozinho sem controle físico (menu do jogo → Controle na tela: Automático / Sempre / Nunca). O botão ◎/✚ alterna direcional e analógico.

## Emulador
Interno (núcleo PPSSPP do libretro, já dentro do APK). Não precisa instalar nada.
- START + SELECT (ou Voltar): menu do jogo — continuar, salvar/carregar estado, reiniciar, sair.
- Ao sair, o jogo continua de onde parou na próxima vez.
- Gráficos (menu do jogo): Desempenho 1x · Equilibrado 2x · Alto 3x + texturas xBRZ 2x + MSAA 2x · Máximo 4x + texturas 3x + MSAA 4x.
- Filtro de tela: Suave, Nítido, Realce de bordas.
- Texturas HD: `Armazenamento/XLauncher/PSP/TEXTURES/<ID do jogo>/` (saves também ficam em `XLauncher/PSP`).
- Alternativa: START → Emulador PSP → PPSSPP / RetroArch externos.

## Fonte
Rajdhani (Indian Type Foundry), SIL Open Font License 1.1.

## Dados e backup
Tudo fica em `Armazenamento/XLauncher/` e sobrevive a desinstalar:
- `PSP/SAVEDATA` — saves dos jogos
- `states/` — ponto automático e estados salvos
- `config/backup.json` — favoritos, apps, tempo jogado, configurações (restaurado sozinho ao reinstalar)

## Jogos embutidos (Phaser)
Dois jogos originais na aba JOGOS, feitos em Phaser 4 e rodando offline dentro do app (`app/src/main/assets/games/`).
- **Salto Neon**: plataforma com 8 fases e 2 chefes. Ⓐ pula (segure: mais alto), Ⓑ corre, Ⓧ solta faísca (depois do bloco laranja), START pausa.
- **Vigília Rubra**: ação com exploração, 5 fases e 5 chefes. Ⓐ pula, Ⓧ corrente, Ⓨ arma secundária (gasta cristais), ▼ agacha. Cada chefe dá uma melhoria (corrente longa, pulo duplo, corrente rubra, mais vida); fases 1, 2, 3 e 5 escondem um fragmento de vida.
- Controle físico repassado pelo app; sem controle aparecem botões na tela (segue a opção Controle na tela do menu do emulador).
- Progresso, recordes e melhorias entram no backup (`minigames`).
- Testar no PC: abrir `app/src/main/assets/games/salto/index.html` ou `vigilia/index.html` no navegador (setas, Z pula, X ataca, C arma, V corre, Enter pausa).
- `node tools/check_levels.mjs` confere se toda fase tem caminho até o fim. `tools/covers.html` gera as capas.
