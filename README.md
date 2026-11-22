# XLauncher

Launcher minimalista para Android 5.0+. Uma aba só, **JOGOS**: jogos Android e PSP juntos, em cards com capa. Feito para controle (GameSir X5 Lite).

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

## Emulador
Interno (núcleo PPSSPP do libretro, já dentro do APK). Não precisa instalar nada.
- START + SELECT (ou Voltar): menu do jogo — continuar, salvar/carregar estado, reiniciar, sair.
- Ao sair, o jogo continua de onde parou na próxima vez.
- Gráficos (menu do jogo): Desempenho 1x · Equilibrado 2x · Alto 3x + texturas xBRZ 2x + MSAA 2x · Máximo 4x + texturas 3x + MSAA 4x.
- Filtro de tela: Suave, Nítido, Realce de bordas.
- Texturas HD: `Armazenamento/XLauncher/PSP/TEXTURES/<ID do jogo>/` (saves também ficam em `XLauncher/PSP`).
- Alternativa: START → Emulador PSP → PPSSPP / RetroArch externos.
