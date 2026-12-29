# Estoa

Tela inicial Android, offline e tudo em um. Substitui o XLauncher.

O código antigo do XLauncher continua no histórico (último commit: `36f6188`, versão 4.3).

Tela inicial com cara de celular: relógio, ícones do **Bunker** (Mensagens, Mapas, Biblioteca, Arquivos), favoritos e uma dock com **Jogos**, **Apps** e **Opções**. O Bunker reúne os módulos que funcionam sem internet e sem depender de grandes empresas.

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

## Família

Mostra, num mapa só, quem compartilha a localização com você (`src/modules/family/`,
`android/.../messages/LocationShare.java`).

- Cada pessoa autoriza no próprio celular, contato por contato, e pode parar quando quiser.
- Ao abrir, o Estoa pede a posição a quem compartilha com você. Só responde quem autorizou.
- Cada celular também manda sozinho a cada 30 min, mesmo com o Estoa fechado.
- Vai pelo mesmo canal das Mensagens (ponta a ponta, Tor ou Wi-Fi local), sem servidor.
- Só a última posição de cada um fica guardada, cifrada com AES-256-GCM (chave no Android Keystore).
- A hora mostrada é a da leitura do GPS. Verde: até 30 min. Amarelo: até 2 h. Vermelho: mais velha.
- Depois de reiniciar o celular, nada é enviado até digitar a senha das Mensagens.

## Usar

- Toque: abre o app ou o módulo do Bunker.
- Segurar: menu (favoritar na tela inicial, mover para Jogos, informações).
- Deslizar para cima ou **Apps**: todos os apps, com busca.
- **Jogos**: pasta com os jogos.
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

## Estoa para PC (Linux Mint)

Mesmo código React do celular, empacotado com Tauri (`src-tauri/`). Regra: o PC copia o que o Android já tem.

- Mesma tela inicial e mesmo Bunker. Sem Favoritos, Jogos e Apps (são apps do Android).
- **Arquivos**: motor de sincronização embutido no pacote (`/usr/bin/estoa-sync`, Syncthing v2.2.0 oficial, MPL-2.0, baixado e conferido por `scripts/fetch-sync-engine.sh`). Não usa nem lê nenhum Syncthing do sistema. Roda enquanto o Estoa está aberto. Configuração, ID e banco em `~/.local/share/com.atx.estoa/sync`. API só local em 127.0.0.1:8385; sincroniza pela porta 22001.
- **Mapas**: baixa o mapa de Goiás (ou escolhe um `.pmtiles`) e guarda em `~/.local/share/com.atx.estoa/maps`. PC sem GPS.
- **Biblioteca**: mesma tela do celular. O leitor é o kiwix-serve oficial (GPLv3, `/usr/bin/estoa-kiwix`, baixado e conferido por `scripts/fetch-kiwix.sh`), só em 127.0.0.1. Livros baixados em `~/.local/share/com.atx.estoa/zim`; também lê pastas e arquivos escolhidos.
- **Mensagens**: mesma tela do celular, com o núcleo do Briar para PC (briar-headless, GPLv3, do submódulo `android/briar`) e um Java mínimo, gerados pelo workflow `briar-pc.yml` e baixados por `scripts/fetch-briar.sh`. Conta, contatos por link (ou QR do celular lido como link) e conversas de texto, pelo Tor, tudo salvo em `~/.local/share/com.atx.estoa/briar`. O núcleo do PC ainda não tem imagens nem caixa postal.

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

GPLv3 ou posterior. Ver `LICENSE`. Etapas 3 e 5 usam libkiwix e Briar (GPL).
