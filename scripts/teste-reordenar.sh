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
# Lê a tela pelo DevTools (build de depuração); os toques são de verdade (adb).
J() { cdp "return ($1)"; }
OX=0; OY=0; DPR=1
calibra() {
  J 'window.__p = null, addEventListener("pointerdown", (e) => (window.__p = [e.clientX, e.clientY]), { capture: true, once: true }), 1' > /dev/null
  adb shell input tap 20 $(( SH / 9 )); sleep 1
  read CX CY DPR <<< "$(J '(window.__p || [0,0]).join(" ") + " " + devicePixelRatio')"
  OX=$(python3 -c "print(round(20 - $CX * $DPR))"); OY=$(python3 -c "print(round($(( SH / 9 )) - $CY * $DPR))")
  log "calibrado: dpr=$DPR deslocamento=$OX,$OY"
}
# centro, em px da tela, do n-ésimo (0..) elemento do grupo $1, ou do seletor $1
pos() {
  local sel="$1"; case "$1" in bunker|favorites|drawer) sel="[data-sort-group=$1]";; esac
  J "(() => { const e = document.querySelectorAll('$sel')[${2:-0}]; if (!e) return ''; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
      return Math.round((r.left + r.width / 2) * $DPR + $OX) + ' ' + Math.round((r.top + r.height / 2) * $DPR + $OY); })()"
}
order() { J "[...document.querySelectorAll('[data-sort-group=$1]')].map((e) => e.textContent.trim()).join(' | ')"; }
zone() { J "(() => { const e = document.querySelector('.drop-zone'); return e ? e.textContent.trim() : '' })()"; }
tap() { adb shell input tap $1 $2; sleep 2; }
# segura em (x1,y1), espera, arrasta até (x2,y2) em passos e solta. $5 = conferir área de soltar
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

SH=$(adb shell wm size | grep -o '[0-9]*x[0-9]*' | tail -1 | cut -dx -f2)
adb install -r "$APK" > /dev/null
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 15
calibra
shot 1-inicio
log "Bunker antes: $(order bunker)"
drag $(pos bunker 0) $(pos bunker 2)
shot 2-bunker-arrastado
log "Bunker depois de arrastar o 1º para o lugar do 3º: $(order bunker)"

# toque rápido ainda abre o módulo
tap $(pos bunker 0); shot 3-modulo-aberto
log "toque rápido abriu módulo: $(J '(document.querySelector(".panel-title") || {}).textContent || "nenhum"')"
adb shell input keyevent KEYCODE_BACK; sleep 2

# gaveta
tap $(pos '.dock button' 1); shot 4-gaveta
log "gaveta antes: $(order drawer | cut -c1-200)"
G0=$(J "document.querySelectorAll('[data-sort-group=drawer]')[0].textContent")
G1=$(J "document.querySelectorAll('[data-sort-group=drawer]')[1].textContent")
drag $(pos drawer 0) $(pos drawer 3)
shot 5-gaveta-reordenada
log "gaveta depois de arrastar '$G0' para o 4º lugar: $(order drawer | cut -c1-200)"
log "prefs.drawerOrder salvo: $(J 'JSON.parse(localStorage.getItem("estoa.prefs.v1") || "{}").drawerOrder?.length || 0') itens"

# sobe dois apps para a tela inicial (área no topo)
read X Y <<< "$(pos drawer 0)"
adb shell input motionevent DOWN $X $Y; sleep 0.9; adb shell input motionevent MOVE $X $(( Y - 30 )); sleep 0.3
read ZX ZY <<< "$(pos .drop-zone)"; log "área de soltar na gaveta: '$(zone)'"; shot 6-area-topo
for i in 1 2 3 4; do adb shell input motionevent MOVE $X $(( Y + (ZY - Y) * i / 4 )); sleep 0.15; done
adb shell input motionevent UP $X $ZY; sleep 1.5
read X Y <<< "$(pos drawer 1)"
adb shell input motionevent DOWN $X $Y; sleep 0.9; adb shell input motionevent MOVE $X $(( Y - 30 )); sleep 0.3
for i in 1 2 3 4; do adb shell input motionevent MOVE $X $(( Y + (ZY - Y) * i / 4 )); sleep 0.15; done
adb shell input motionevent UP $X $ZY; sleep 1.5
adb shell input keyevent KEYCODE_BACK; sleep 2
shot 7-inicio-com-favoritos
log "favoritos depois de subir 2 apps: $(order favorites)"

# reordena os favoritos
drag $(pos favorites 0) $(pos favorites 1)
log "favoritos depois de trocar: $(order favorites)"

# segurar e soltar abre o menu do app (uma vez só)
read X Y <<< "$(pos favorites 0)"; hold $X $Y
shot 8-menu
log "menu ao segurar: $(J "document.querySelectorAll('.sheet').length") folha(s), título '$(J "(document.querySelector('.sheet-title') || {}).textContent || ''")'"
adb shell input keyevent KEYCODE_BACK; sleep 2

# desce um favorito para a gaveta (área acima da dock)
read X Y <<< "$(pos favorites 1)"
adb shell input motionevent DOWN $X $Y; sleep 0.9; adb shell input motionevent MOVE $X $(( Y + 30 )); sleep 0.3
read ZX ZY <<< "$(pos .drop-zone)"; log "área de soltar na tela inicial: '$(zone)'"; shot 9-area-baixo
for i in 1 2 3 4; do adb shell input motionevent MOVE $X $(( Y + (ZY - Y) * i / 4 )); sleep 0.15; done
adb shell input motionevent UP $X $ZY; sleep 1.5
shot 9-desceu
log "favoritos depois de descer o 2º: $(order favorites)"
log "gaveta abriu sem querer ao arrastar? $(J '!!document.querySelector(".panel")')"

log "prefs: $(J 'localStorage.getItem("estoa.prefs.v1")' | cut -c1-400)"
BUNKER_ANTES=$(order bunker); FAV_ANTES=$(order favorites)

# reinstala por cima e confere que a ordem ficou
adb install -r "$APK" > /dev/null
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 15
shot 10-depois-de-reinstalar
B_R=$(order bunker); F_R=$(order favorites)
log "depois de reinstalar: Bunker: $B_R"
log "depois de reinstalar: Favoritos: $F_R"
[ -n "$B_R" ] && [ "$B_R" = "$BUNKER_ANTES" ] && [ "$F_R" = "$FAV_ANTES" ] && log "ORDEM MANTIDA" || log "ORDEM MUDOU"
adb logcat -d | grep -iE "Uncaught|FATAL" | tail -40 > "$OUT/erros.txt"
log "erros JS: $(wc -l < "$OUT/erros.txt")"
echo fim
