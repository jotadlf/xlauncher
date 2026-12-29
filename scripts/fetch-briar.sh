#!/usr/bin/env bash
# Baixa o núcleo das Mensagens para o PC (briar-headless + Java mínimo),
# gerado pelo workflow "Motor das Mensagens (PC)" (.github/workflows/briar-pc.yml)
# no release motor-mensagens-pc-2, confere o SHA-256 e coloca em
# src-tauri/resources/estoa-briar-pc.tar.gz
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/src-tauri/resources/estoa-briar-pc.tar.gz"
BASE="https://github.com/jotadlf/xlauncher/releases/download/motor-mensagens-pc-2"
# Hash fixado do pacote aceito; vazio = confere com o .sha256 do mesmo release.
BRIAR_PC_SHA256="${BRIAR_PC_SHA256:-47235a1de75314065884e363662312b3768119b435f8f7e284e7f669aa866be5}"
[ -f "$OUT" ] && { echo "núcleo já presente: $OUT"; exit 0; }
mkdir -p "$(dirname "$OUT")"
TMP="$OUT.part"
curl -fsSL -o "$TMP" "$BASE/estoa-briar-pc.tar.gz"
GOT="$(sha256sum "$TMP" | cut -d' ' -f1)"
WANT="$BRIAR_PC_SHA256"
[ -n "$WANT" ] || WANT="$(curl -fsSL "$BASE/estoa-briar-pc.tar.gz.sha256" | cut -d' ' -f1)"
[ "$GOT" = "$WANT" ] || { echo "hash não confere: $GOT"; rm -f "$TMP"; exit 1; }
mv "$TMP" "$OUT"
echo "núcleo pronto: $OUT ($GOT)"
