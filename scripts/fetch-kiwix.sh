#!/usr/bin/env bash
# Baixa o leitor de ZIM do Estoa para PC: kiwix-serve oficial (kiwix-tools,
# GPLv3, binário estático linux-x86_64), confere o SHA-256 publicado pelo
# Kiwix e coloca como sidecar do Tauri:
# src-tauri/binaries/estoa-kiwix-x86_64-unknown-linux-gnu
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/src-tauri/binaries/estoa-kiwix-x86_64-unknown-linux-gnu"
[ -x "$OUT" ] && { echo "leitor já presente: $OUT"; exit 0; }
WORK="$(mktemp -d)"
BASE="https://download.kiwix.org/release/kiwix-tools"
# Fixados: versão e hash lidos do download oficial em 29/12/2026 (o Kiwix não publica .sha256).
KIWIX_TOOLS_VERSION="${KIWIX_TOOLS_VERSION:-4.0.0}"
KIWIX_SHA256="${KIWIX_SHA256:-15c1737f506181916b5c1785eec82b0ebb8f0a8b0fece821de2e25d3c83128e5}"
# Versão: a fixada em KIWIX_TOOLS_VERSION ou a mais nova publicada.
VERSION="${KIWIX_TOOLS_VERSION:-$(curl -fsSL "$BASE/" | grep -oE 'kiwix-tools_linux-x86_64-[0-9]+\.[0-9]+\.[0-9]+\.tar\.gz' | sed -E 's/.*-([0-9.]+)\.tar\.gz/\1/' | sort -uV | tail -1)}"
[ -n "$VERSION" ] || { echo "não achei a versão do kiwix-tools"; exit 1; }
echo "kiwix-tools $VERSION"
TGZ="kiwix-tools_linux-x86_64-$VERSION.tar.gz"
curl -fsSL -o "$WORK/$TGZ" "$BASE/$TGZ"
GOT="$(sha256sum "$WORK/$TGZ" | cut -d' ' -f1)"
echo "sha256 $GOT"
# Confere com o hash fixado aqui (KIWIX_SHA256) ou com o publicado pelo Kiwix.
WANT="${KIWIX_SHA256:-}"
if [ -z "$WANT" ]; then
  for ext in sha256 sha256sum; do
    if curl -fsSL -o "$WORK/sum" "$BASE/$TGZ.$ext"; then WANT="$(cut -d' ' -f1 "$WORK/sum")"; break; fi
  done
fi
[ -n "$WANT" ] || { echo "sem hash para conferir: fixe KIWIX_SHA256 ($GOT)"; exit 1; }
[ "$GOT" = "$WANT" ] || { echo "hash não confere"; exit 1; }
tar -xzf "$WORK/$TGZ" -C "$WORK"
BIN="$(find "$WORK" -type f -name kiwix-serve | head -1)"
[ -n "$BIN" ] || { echo "kiwix-serve não encontrado no pacote"; exit 1; }
mkdir -p "$(dirname "$OUT")"
install -m 755 "$BIN" "$OUT"
rm -rf "$WORK"
"$OUT" --version | head -3
