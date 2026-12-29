#!/usr/bin/env bash
# Baixa o leitor de ZIM do Estoa para PC: kiwix-serve oficial (kiwix-tools,
# GPLv3, binário estático linux-x86_64), confere o SHA-256 publicado pelo
# Kiwix e coloca como sidecar do Tauri:
# src-tauri/binaries/estoa-kiwix-x86_64-unknown-linux-gnu
set -euo pipefail
VERSION="${KIWIX_TOOLS_VERSION:-3.7.0}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/src-tauri/binaries/estoa-kiwix-x86_64-unknown-linux-gnu"
[ -x "$OUT" ] && { echo "leitor já presente: $OUT"; exit 0; }
WORK="$(mktemp -d)"
TGZ="kiwix-tools_linux-x86_64-$VERSION.tar.gz"
BASE="https://download.kiwix.org/release/kiwix-tools"
curl -fsSL -o "$WORK/$TGZ" "$BASE/$TGZ"
curl -fsSL -o "$WORK/$TGZ.sha256" "$BASE/$TGZ.sha256"
( cd "$WORK" && sha256sum -c "$TGZ.sha256" )
tar -xzf "$WORK/$TGZ" -C "$WORK"
BIN="$(find "$WORK" -type f -name kiwix-serve | head -1)"
[ -n "$BIN" ] || { echo "kiwix-serve não encontrado no pacote"; exit 1; }
mkdir -p "$(dirname "$OUT")"
install -m 755 "$BIN" "$OUT"
rm -rf "$WORK"
"$OUT" --version | head -3
