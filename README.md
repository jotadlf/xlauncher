# XLauncher

Launcher minimalista de jogos para Android 5.0+. Mostra jogos Android e ROMs (PSP, PS1, PS2, Xbox) em cards com capa. Feito para controle (GameSir X5 Lite).

## Baixar
Aba **Releases** → `XLauncher.apk`.

## Pastas
```
ROMs/
 ├─ psp/
 ├─ ps1/
 ├─ ps2/
 ├─ xbox/
 └─ covers/        (opcional: capas próprias)
     ├─ psp/  Nome do Jogo.png
     └─ ...
```
A pasta `ROMs` é detectada sozinha na memória interna ou no cartão SD. Para escolher outra: START → Pasta de ROMs.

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
| Y | Atualizar biblioteca |
| START | Opções |

## Emuladores suportados
- PSP: PPSSPP (ou RetroArch)
- PS1: DuckStation, ePSXe ou RetroArch (pcsx_rearmed)
- PS2: NetherSX2 / AetherSX2
- Xbox: sem emulador fixo → abre "Abrir com…"
