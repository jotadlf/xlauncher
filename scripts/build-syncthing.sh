#!/usr/bin/env bash
# Compila o Syncthing para Android (arm64) e coloca no APK como
# android/app/src/main/jniLibs/arm64-v8a/libsyncthing.so.
# Roda no CI (GitHub Actions), que já tem o Android NDK instalado.
#
# Uso: scripts/build-syncthing.sh   (variáveis abaixo podem ser trocadas)
set -euo pipefail

SYNCTHING_VERSION="${SYNCTHING_VERSION:-v2.2.0}"
# commit da tag oficial, para não compilar outra coisa se a tag mudar
SYNCTHING_COMMIT="${SYNCTHING_COMMIT:-4c7658921531133bfcb7f73679bf4263555d5332}"
API=26
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/android/app/src/main/jniLibs/arm64-v8a"
NDK="${ANDROID_NDK_LATEST_HOME:-${ANDROID_NDK_HOME:-}}"
[ -d "$NDK" ] || { echo "Android NDK não encontrado"; exit 1; }
CC="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/aarch64-linux-android${API}-clang"
[ -x "$CC" ] || { echo "compilador não encontrado: $CC"; exit 1; }

WORK="$(mktemp -d)"
git clone --quiet --depth 1 --branch "$SYNCTHING_VERSION" https://github.com/syncthing/syncthing "$WORK/st"
cd "$WORK/st"
got="$(git rev-parse HEAD)"
[ "$got" = "$SYNCTHING_COMMIT" ] || { echo "commit inesperado: $got"; exit 1; }

# cgo ligado: no Android o DNS só funciona pelo resolvedor do sistema.
# -checklinkname=0: a lib de interfaces de rede (anet) precisa disso no Android.
export CGO_ENABLED=1
export EXTRA_LDFLAGS="-s -checklinkname=0"
export VERSION="$SYNCTHING_VERSION"
go run build.go -goos android -goarch arm64 -cc "$CC" -no-upgrade build syncthing

mkdir -p "$OUT"
cp syncthing "$OUT/libsyncthing.so"
file "$OUT/libsyncthing.so" || true
ls -la "$OUT"
