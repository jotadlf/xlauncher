# Estoa

Tela inicial Android, offline e tudo em um. Substitui o XLauncher.

O código antigo do XLauncher continua no histórico (último commit: `36f6188`, versão 4.3).

Tela inicial com cara de celular: relógio, ícones do **Bunker** (Mensagens, Mapas, Biblioteca, Arquivos), favoritos e uma dock com **Apps**, **Opções** e **Pânico**. O Bunker reúne os módulos que funcionam sem internet e sem depender de grandes empresas.

Stack: React + Vite + Capacitor 9. Plugins nativos em Java, em `android/app/src/main/java/com/atx/estoa/`.

## Etapas

| Etapa | Módulo | Estado |
|---|---|---|
| 1 | Base: tela inicial, abas, gaveta de apps, favoritos | feito |
| 2 | Arquivos: Syncthing embutido (pastas, aparelhos, enviar/receber) | feito |
| 3 | Biblioteca: Kiwix via libkiwix, página inicial por grupos | planejado |
| 4 | Mapas: MapLibre offline (Goiás) | planejado |
| 5 | Mensagens: núcleo Briar/Bramble + Tor, tudo salvo no celular | planejado |

Cada módulo fica em `src/modules/registry.ts`. Para ligar um módulo, preencha `Screen` com a tela real. O ícone de app de cada módulo fica em `src/home/appIcons.tsx` (chave = `id` do módulo).

## Arquivos (Syncthing embutido)

O motor é o Syncthing oficial (v2.2.0), compilado no CI para Android arm64
(`scripts/build-syncthing.sh`) e levado no APK como `libsyncthing.so`.
Ele roda num serviço em primeiro plano (`android/.../sync/SyncService.java`)
e a interface fala com ele pela API local em `127.0.0.1:8385`.

- Pastas: nome, ID, caminho, tipo (enviar e receber, só enviar, só receber), aparelhos.
- Aparelhos: adicionar por QR ou ID colado, aceitar pedidos, renomear, remover.
- Opções: só no Wi-Fi, liga junto com o celular, importar o `config.zip` do Syncthing-Fork
  (mantém o ID do aparelho), exportar a identidade, registro do motor.
- Sem versionamento no celular (fica no PC).

Permissões que o Android pede: acesso a todos os arquivos (para DCIM, Documents etc.),
notificação (aviso fixo do serviço) e, de preferência, sair da economia de bateria.

## Usar

- Toque: abre o app ou o módulo do Bunker.
- Segurar: menu (favoritar na tela inicial, informações).
- Deslizar para cima ou **Apps**: todos os apps, com busca.
- **Opções**: usar o Estoa como tela inicial.
- Controle ou teclado: setas movem o foco, Enter abre, `m` abre o menu.

## Baixar e instalar (Linux Mint)

APK de cada build: aba **Releases** → `Estoa.apk`.

```bash
sudo apt install adb
# no celular: Configurações > Sobre > toque 7x em "Versão do MIUI"; depois Opções do desenvolvedor > Depuração USB
adb devices            # aceite a chave no celular
adb install -r Estoa.apk
```

Depois: Configurações > Apps > Apps padrão > Tela inicial > Estoa (ou engrenagem do Estoa > Usar como tela inicial).

## Mensagens: convite único e tela (Android)

- **Convite único** (`OneInvite.java`): o QR leva o link do Briar, um endereço `.onion` temporário e um código de uso único. Quem lê adiciona o link e manda o seu de volta pelo Tor para esse endereço; com o código certo, o outro lado adiciona sozinho. Vale 15 min, serve uma vez, 5 códigos errados fecham. Sem Tor conectado, a tela volta ao QR de dois lados. O texto `briar://` continua servindo para o app Briar. No PC, o núcleo (`pc/briar-estoa/EstoaInvite.java`, cópia do `OneInvite`) faz o mesmo: gera e lê o convite único.
- **Sem print**: `FLAG_SECURE` no Estoa inteiro (tela inicial, módulos, gravação de tela, miniatura nos Recentes). Apps abertos por cima não são afetados. No PC, a janela pede proteção de conteúdo (`contentProtected`), que só vale no Windows e no macOS; no Linux não há como bloquear.
- **Papel de parede** das conversas na engrenagem (só CSS, fica no aparelho).

## Rotas offline (Mapa, Android)

- Motor: BRouter (MIT), submódulo `android/brouter` fixado num commit; o módulo Gradle `:brouter` (`android/brouter-lib`) compila só o roteamento. Perfis (carro `car-vario`, a pé `hiking-mountain`, bicicleta `trekking`) em `android/app/src/main/assets/brouter`.
- Dados: pedaços `.rd5` de 5° x 5° do brouter.de (gerados toda semana do OpenStreetMap, com relevo), guardados no release `rotas` pelo workflow `rotas.yml`. Pacote de Goiás e DF = 4 pedaços. Lista em `src/modules/maps/routes.ts`.
- Uso: baixar o pacote em Baixar mapas, segurar o dedo num ponto e tocar em Rota até aqui. Sai da posição do GPS ou de outro ponto escolhido. Tudo sem internet.

## Estoa para PC (Linux Mint)

Mesmo código React do celular, empacotado com Tauri (`src-tauri/`). Regra: o PC copia o que o Android já tem.

- Mesma tela inicial e mesmo Bunker. Sem Favoritos e apps do Android. Ícones e botões (Pânico, Opções, Gaveta) mudam de lugar segurando e arrastando com o mouse; a área no topo manda para a gaveta (botão Gaveta ou roda do mouse para baixo).
- **Senha do Estoa**: a mesma do celular (2 números, 2 letras, 2 símbolos). Tranca o Bunker a cada 24 h e quando o Estoa reabre; 3 tentativas livres, depois espera que dobra (até 1 h). Pânico na tela inicial apaga só as Mensagens. Desinstalar o `.deb` também apaga só as Mensagens (`src-tauri/deb/postrm.sh`); Arquivos, Biblioteca, Mapas e Estoque ficam.
- **Arquivos**: motor de sincronização embutido no pacote (`/usr/bin/estoa-sync`, Syncthing v2.2.0 oficial, MPL-2.0, baixado e conferido por `scripts/fetch-sync-engine.sh`). Não usa nem lê nenhum Syncthing do sistema. Roda enquanto o Estoa está aberto. Configuração, ID e banco em `~/.local/share/com.atx.estoa/sync`. API só local em 127.0.0.1:8385; sincroniza pela porta 22001.
- **Mapas**: mesmo catálogo do celular (mundo leve por baixo, Brasil completo, estados, países), vários mapas juntos, ou um `.pmtiles` escolhido. Guarda em `~/.local/share/com.atx.estoa/maps` ou numa pasta escolhida (`estoa-mapas`, ex.: HD externo). Rotas offline com o BRouter (mesmo do celular, `pc/rotas/Cli.java` no jar `estoa-rotas.jar` do núcleo). PC sem GPS: botão direito › Estou aqui marca a posição deste PC (fica só nele) e vale como partida das rotas.
- **Biblioteca**: mesma tela do celular. O leitor é o kiwix-serve oficial (GPLv3, `/usr/bin/estoa-kiwix`, baixado e conferido por `scripts/fetch-kiwix.sh`), só em 127.0.0.1. Livros baixados em `~/.local/share/com.atx.estoa/zim`; também lê pastas e arquivos escolhidos.
- **Mensagens**: mesma tela do celular, com o núcleo do Briar para PC (briar-headless, GPLv3, do submódulo `android/briar`) e um Java mínimo, gerados pelo workflow `briar-pc.yml` e baixados por `scripts/fetch-briar.sh`. Leva o núcleo do Estoa (`pc/briar-estoa/EstoaEngine.java`, cópia do `MessagesEngine` do Android, numa rota só `POST /v1/estoa/call`): imagens, foto de perfil, grupos (convite por QR/link), apagar e editar para todos, localização recebida e camada Pessoas no mapa. As preferências ficam no banco cifrado do Briar, nada das conversas no registro. Tudo salvo em `~/.local/share/com.atx.estoa/briar`. Webcam para ler QR e tirar foto (WebKitGTK, só câmera, nada vai para o disco); sem webcam, o QR vem de uma imagem. Chave das Mensagens presa ao TPM (opcional, Configurações › Chip de segurança): `pc/briar-estoa/EstoaTpm.java` faz um HMAC dentro do TPM com `tpm2-tools` (`/dev/tpmrm0`; o usuário precisa estar no grupo `tss`). Sem volta: limpar o TPM ou trocar a placa-mãe perde as Mensagens. Sem caixa postal e sem GPS.
- **Estoque**: mesma tela do celular. O arquivo `estoque-<aparelho>.json` fica em `~/.local/share/com.atx.estoa/estoque` e vai para o celular pela sincronização do próprio Estoa.

Instalar: baixe `Estoa-pc.deb` em **Releases** (tag `pc-v…`) e rode:

```bash
sudo apt install ./Estoa-pc.deb
```

Ou, sem instalar: `chmod +x Estoa-pc.AppImage && ./Estoa-pc.AppImage`.

Desenvolver: `scripts/fetch-sync-engine.sh`, `scripts/fetch-kiwix.sh`, `scripts/fetch-briar.sh` e depois `npm run desktop` (precisa de Rust e `libwebkit2gtk-4.1-dev`).

## Chave de assinatura

A chave **nunca** vai para o repositório. Sem chave configurada, o CI assina com uma chave temporária: para atualizar, desinstale a versão anterior antes.

Chave fixa (uma vez, no seu PC):

```bash
keytool -genkeypair -keystore estoa.jks -alias estoa -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 estoa.jks > estoa.jks.b64
```

No GitHub: Settings > Secrets and variables > Actions > New repository secret:

- `ESTOA_KEYSTORE_B64`: conteúdo de `estoa.jks.b64`
- `ESTOA_KEYSTORE_PASSWORD`: a senha escolhida

Guarde `estoa.jks` e a senha fora do repositório (ex.: Bitwarden). Perdeu a chave, perde as atualizações.

## Desenvolver

```bash
npm install
npm run dev            # interface no navegador, com apps de exemplo
npm run sync           # build + copia para android/
```

Requer Node 24 e Java 21.

## Licença

GPLv3 ou posterior. Ver `LICENSE`. Etapas 3 e 5 usam libkiwix e Briar (GPL). As rotas usam o BRouter (MIT).
