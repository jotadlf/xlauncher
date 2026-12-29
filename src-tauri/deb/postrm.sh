#!/bin/sh
# Estoa para PC: ao desinstalar, apaga só as Mensagens de cada pessoa do PC
# (decisão dele). Arquivos, Biblioteca, Mapas e Estoque ficam.
set -e
case "$1" in
  remove|purge)
    for home in /root /home/*; do
      d="$home/.local/share/com.atx.estoa"
      [ -d "$d" ] || continue
      if [ -d "$d/briar/key" ]; then
        find "$d/briar/key" -type f -exec shred -u -z {} \; 2>/dev/null || true
      fi
      rm -rf "$d/briar" "$d/briar-runtime" "$d/briar.log" "$d/localizacoes.json" "$d/bloqueio.json" 2>/dev/null || true
    done
    ;;
esac
exit 0
