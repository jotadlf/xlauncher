#!/usr/bin/env bash
# Teste no emulador (CI): segurar e arrastar ícones na tela inicial e na gaveta,
# subir app da gaveta para a tela inicial, descer de volta, e a ordem ficar
# depois de reinstalar por cima. Resultado em teste/reordenar.txt e prints.
set -u
APK=${1:-app-debug.apk}
OUT=teste
mkdir -p "$OUT"
R="$OUT/reordenar.txt"
PKG=com.atx.estoa
log() { echo "$*" | tee -a "$R"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
dump() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null; }
cdp() {
  PID=$(adb shell pidof $PKG | tr -d '\r')
  adb forward --remove-all >/dev/null 2>&1
  adb forward tcp:9222 localabstract:webview_devtools_remote_$PID >/dev/null
  node scripts/cdp.mjs "$1"
}
# centro do elemento com texto exato $1 (o n-ésimo, $2)
xy() {
  dump
  python3 - "$1" "${2:-1}" "$OUT/ui.xml" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want, nth = sys.argv[1], int(sys.argv[2])
try: root = ET.parse(sys.argv[3]).getroot()
except Exception: sys.exit(0)
k = 0
for n in root.iter('node'):
    t = (n.get('text') or n.get('content-desc') or '').strip()
    if t == want:
        a, b, c, d = map(int, re.findall(r'\d+', n.get('bounds')))
        if c > a and d > b:
            k += 1
            if k == nth: print((a + c) // 2, (b + d) // 2); break
PY
}
# textos na tela entre o título $1 e o título $2 (ordem dos ícones)
order() {
  dump
  python3 - "$1" "$2" "$OUT/ui.xml" <<'PY'
import sys, xml.etree.ElementTree as ET
a, b = sys.argv[1], sys.argv[2]
root = ET.parse(sys.argv[3]).getroot()
on, out = False, []
for n in root.iter('node'):
    t = (n.get('text') or '').strip()
    if not t: continue
    if t == a: on = True; continue
    if t == b: break
    if on and t not in out: out.append(t)
print(' | '.join(out))
PY
}
tap() { local p; p=$(xy "$1"); [ -n "$p" ] && adb shell input tap $p && return 0; log "  não achou '$1'"; return 1; }
# segura em (x1,y1), espera, arrasta até (x2,y2) em passos e solta
drag() {
  adb shell input motionevent DOWN $1 $2
  sleep 0.9
  for i in 1 2 3 4 5 6 7 8; do
    adb shell input motionevent MOVE $(( $1 + ($3 - $1) * i / 8 )) $(( $2 + ($4 - $2) * i / 8 ))
    sleep 0.15
  done
  sleep 0.4
  adb shell input motionevent UP $3 $4
  sleep 1.5
}
# segura e solta sem arrastar
hold() { adb shell input motionevent DOWN $1 $2; sleep 1; adb shell input motionevent UP $1 $2; sleep 1.5; }

adb install -r "$APK" > /dev/null
D=$(adb shell wm density | grep -o '[0-9]*' | tail -1); D=${D:-420}
px() { echo $(( $1 * D / 160 )); } # px de CSS para px da tela
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 15
shot 1-inicio
log "Bunker antes: $(order Bunker Favoritos)"
B1=$(order Bunker Favoritos | awk -F' \\| ' '{print $1}')
B3=$(order Bunker Favoritos | awk -F' \\| ' '{print $3}')
log "arrasta '$B1' para o lugar de '$B3'"
drag $(xy "$B1") $(xy "$B3")
shot 2-bunker-arrastado
BUNKER_DEPOIS=$(order Bunker Favoritos)
log "Bunker depois: $BUNKER_DEPOIS"

# toque rápido ainda abre o módulo
tap "$B3" && sleep 4 && shot 3-modulo-aberto && log "toque rápido abriu: $(dump; grep -c 'Fechar\|Voltar' $OUT/ui.xml) marcas de tela aberta"
adb shell input keyevent KEYCODE_BACK; sleep 2

# gaveta
tap Apps; sleep 3
shot 4-gaveta
G=$(order "Fechar" "zzz-fim")
log "gaveta antes: $G"
A1=$(echo "$G" | awk -F' \\| ' '{print $1}')
A2=$(echo "$G" | awk -F' \\| ' '{print $2}')
A4=$(echo "$G" | awk -F' \\| ' '{print $4}')
log "arrasta '$A1' para o lugar de '$A4' na gaveta"
drag $(xy "$A1") $(xy "$A4")
shot 5-gaveta-reordenada
log "gaveta depois: $(order "Fechar" "zzz-fim")"

# sobe dois apps para a tela inicial (área de soltar no topo)
read X Y <<< "$(xy "$A2")"; drag $X $Y $X $(px 50)
shot 6-subiu-1
read X Y <<< "$(xy "$A1")"; drag $X $Y $X $(px 50)
adb shell input keyevent KEYCODE_BACK; sleep 2
shot 7-inicio-com-favoritos
FAV=$(order Favoritos Jogos)
log "favoritos depois de subir '$A2' e '$A1': $FAV"

# reordena os favoritos
F1=$(echo "$FAV" | awk -F' \\| ' '{print $1}')
F2=$(echo "$FAV" | awk -F' \\| ' '{print $2}')
drag $(xy "$F1") $(xy "$F2")
log "favoritos depois de trocar: $(order Favoritos Jogos)"

# segurar e soltar abre o menu do app
read X Y <<< "$(xy "$F1")"; hold $X $Y
shot 8-menu
log "menu ao segurar: $(dump; grep -o 'Tirar da tela inicial' $OUT/ui.xml | head -1)"
adb shell input keyevent KEYCODE_BACK; sleep 2

# desce um favorito para a gaveta (área acima da dock)
read X Y <<< "$(xy "$F2")"; read JX JY <<< "$(xy Jogos)"
drag $X $Y $X $(( JY - $(px 115) ))
shot 9-desceu
log "favoritos depois de descer '$F2': $(order Favoritos Jogos)"

log "prefs: $(cdp 'return localStorage.getItem("estoa.prefs.v1")')"
BUNKER_ANTES_REINSTALAR=$(order Bunker Favoritos)
FAV_ANTES_REINSTALAR=$(order Favoritos Jogos)

# reinstala por cima e confere que a ordem ficou
adb install -r "$APK" > /dev/null
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 15
shot 10-depois-de-reinstalar
B_R=$(order Bunker Favoritos); F_R=$(order Favoritos Jogos)
log "depois de reinstalar: Bunker: $B_R"
log "depois de reinstalar: Favoritos: $F_R"
[ "$B_R" = "$BUNKER_ANTES_REINSTALAR" ] && [ "$F_R" = "$FAV_ANTES_REINSTALAR" ] && log "ORDEM MANTIDA" || log "ORDEM MUDOU"
adb logcat -d | grep -iE "chromium.*(Uncaught|Error)|FATAL" | tail -40 > "$OUT/erros.txt"
log "erros JS: $(wc -l < "$OUT/erros.txt")"
echo fim
