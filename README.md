# XLauncher

Launcher minimalista de jogos para Android 5.0+. Mostra jogos Android e ROMs (PSP, PS1, PS2, Xbox) em cards com capa. Feito para controle (GameSir X5 Lite).

## Baixar
Aba **Releases** → `XLauncher.apk`.

## Pastas
```
Armazenamento/ROMs/
 ├─ psp/  ps1/  ps2/  xbox/
 ├─ nes/  snes/  n64/  gb/  gbc/  gba/  nds/        → aba RETRÔ
 ├─ megadrive/  mastersystem/  gamegear/  arcade/  atari/
 └─ covers/<sistema>/Nome do Jogo.png               (capas próprias, opcional)
```
`Armazenamento/ROMs` é lido automaticamente. Outras pastas: START → Pastas de ROMs → Adicionar.
Uma pasta adicionada pode ser a raiz (com subpastas) ou a pasta de um sistema (ex.: `Download/snes`).
Também funciona com cada jogo na própria pasta (`ROMs/God of War/jogo.iso`): o sistema é detectado pelo arquivo (ISO de PSP/PS1/PS2/Xbox, ZIP pelo conteúdo) e o nome da pasta vira o nome do jogo. Uma imagem dentro da pasta vira a capa.
ROM nova: **Y** ou START → Reler pastas de ROMs.

## Fundo e sons
- Fundo do jogo selecionado: imagem `background`/`fanart` na pasta do jogo, `ROMs/backgrounds/<sistema>/Nome.png`, ou screenshot da base libretro. Sem isso, capa desfocada.
- Sons de navegação: START → Sons.

## Tela inicial
START → Tela inicial. No HyperOS, se o pedido não aparecer, abre a tela "Apps padrão → App de início".

## Capas
1. Imagem com o mesmo nome da ROM (`.png/.jpg`) ao lado dela ou em `ROMs/covers/<sistema>/`.
2. Se não houver, baixa da base libretro-thumbnails. O nome da ROM precisa ser parecido com o nome oficial, ex.: `God of War - Chains of Olympus (USA).iso`.

## Controle
| Botão | Ação |
|---|---|
| ◀ ▶ | Navegar cards |
| ▲ ▼ / L1 R1 | Trocar seção |
| L2 R2 | Pular 8 cards |
| A | Jogar |
| X | Mover app entre ANDROID e APPS |
| Y | Reler pastas |
| START | Opções |

## Emuladores suportados
- PSP: PPSSPP (ou RetroArch)
- PS1: DuckStation, ePSXe ou RetroArch (pcsx_rearmed)
- PS2: NetherSX2 / AetherSX2
- Retrô: NES.emu, Snes9x EX+, GBC.emu, My Boy!, GBA.emu, Mupen64Plus FZ, DraStic, MD.emu, NEO.emu, 2600.emu ou RetroArch
- Xbox: sem emulador fixo → abre "Abrir com…"
