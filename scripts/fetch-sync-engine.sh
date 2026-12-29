#!/usr/bin/env bash
# Baixa o motor de sincronização do Estoa para PC (Syncthing v2.2.0 oficial,
# linux-amd64, MPL-2.0), confere o SHA-256 e coloca como sidecar do Tauri:
# src-tauri/binaries/estoa-sync-x86_64-unknown-linux-gnu
set -euo pipefail
VERSION=v2.2.0
SHA256=7482a95771c7ac7adf1b59dd1c471ca11ab54387c35557a209d09a7b363dcda4
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/src-tauri/binaries/estoa-sync-x86_64-unknown-linux-gnu"
[ -x "$OUT" ] && { echo "motor já presente: $OUT"; exit 0; }
WORK="$(mktemp -d)"
TGZ="syncthing-linux-amd64-$VERSION.tar.gz"
curl -fsSL -o "$WORK/$TGZ" "https://github.com/syncthing/syncthing/releases/download/$VERSION/$TGZ"
echo "$SHA256  $WORK/$TGZ" | sha256sum -c -
tar -xzf "$WORK/$TGZ" -C "$WORK"
mkdir -p "$(dirname "$OUT")"
install -m 755 "$WORK/syncthing-linux-amd64-$VERSION/syncthing" "$OUT"
rm -rf "$WORK"
echo "motor pronto: $OUT"
