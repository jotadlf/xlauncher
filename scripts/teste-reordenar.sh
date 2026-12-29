#!/usr/bin/env bash
# Teste no emulador (CI): todo ícone da tela inicial se move (Bunker, Jogos,
# Apps, Opções, Pânico e apps), entre a grade, a barra de baixo e a gaveta,
# e a arrumação fica depois de reinstalar por cima. Resultado em teste/.
set -u
APK=${1:-app-debug.apk}
OUT=teste
mkdir -p "$OUT"
R="$OUT/reordenar.txt"
PKG=com.atx.estoa
log() { echo "$*" | tee -a "$R"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
cdp() {
  PID=$(adb shell pidof $PKG | tr -d '\r')
  adb forward --remove-all >/dev/null 2>&1
  adb forward tcp:9222 localabstract:webview_devtools_remote_$PID >/dev/null
  node scripts/cdp.mjs "$1"
}
J() { cdp "return ($1)"; }
OX=0; OY=0; DPR=1
calibra() {
  J 'window.__p = null, addEventListener("pointerdown", (e) => (window.__p = [e.clientX, e.clientY]), { capture: true, once: true }), 1' > /dev/null
  adb shell input tap 20 $(( SH / 9 )); sleep 1
  read CX CY DPR <<< "$(J '(window.__p || [0,0]).join(" ") + " " + devicePixelRatio')"
  OX=$(python3 -c "print(round(20 - $CX * $DPR))"); OY=$(python3 -c "print(round($(( SH / 9 )) - $CY * $DPR))")
  log "calibrado: dpr=$DPR deslocamento=$OX,$OY"
}
# centro, em px da tela, do elemento do seletor $1 ($2 = "right" para a ponta direita)
pos() {
  J "(() => { const e = document.querySelector('$1'); if (!e) return ''; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
      const x = '${2:-}' === 'right' ? r.right - 12 : r.left + r.width / 2;
      return Math.round(x * $DPR + $OX) + ' ' + Math.round((r.top + r.height / 2) * $DPR + $OY); })()"
}
it() { pos "[data-sort-id=\"$1\"]"; }
ids() { J "[...document.querySelectorAll('[data-sort-list=$1] [data-sort-id]')].map((e) => e.dataset.sortId).join(' ')"; }
has() { case " $(ids $1) " in *" $2 "*) echo sim;; *) echo NAO;; esac; }
drawerx() { J "[...document.querySelectorAll('[data-sort-group=drawer-x]')].map((e) => e.dataset.sortId).join(' ')"; }
zone() { J "(() => { const e = document.querySelector('.drop-zone'); return e ? e.textContent.trim() : '' })()"; }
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
# segura (x,y), mexe um pouco para a área de soltar aparecer, e solta nela
dragzone() {
  adb shell input motionevent DOWN $1 $2; sleep 0.9
  adb shell input motionevent MOVE $1 $(( $2 + 25 )); sleep 0.4
  read ZX ZY <<< "$(pos .drop-zone)"; log "  área: '$(zone)'"
  for i in 1 2 3 4 5; do adb shell input motionevent MOVE $(( $1 + (ZX - $1) * i / 5 )) $(( $2 + (ZY - $2) * i / 5 )); sleep 0.15; done
  sleep 0.3; adb shell input motionevent UP $ZX $ZY; sleep 1.5
}
hold() { adb shell input motionevent DOWN $1 $2; sleep 1; adb shell input motionevent UP $1 $2; sleep 1.5; }
tap() { adb shell input tap $1 $2; sleep 2; }
back() { adb shell input keyevent KEYCODE_BACK; sleep 2; }

SH=$(adb shell wm size | grep -o '[0-9]*x[0-9]*' | tail -1 | cut -dx -f2)
adb install -r "$APK" > /dev/null
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 15
calibra
shot 1-inicio
log "grade: $(ids top)"
log "barra: $(ids dock)"

log "1. Pânico para o começo da barra"
drag $(it s:panic) $(it s:games)
log "   barra: $(ids dock)"
shot 2-barra-reordenada

log "2. Pânico sobe para a grade (no lugar do 2º ícone)"
SEG=$(ids top | awk '{print $2}')
drag $(it s:panic) $(it "$SEG")
log "   grade: $(ids top)"
log "   barra: $(ids dock)"
shot 3-panico-em-cima

log "3. Jogos desce para a gaveta (área no topo)"
dragzone $(it s:games)
log "   barra: $(ids dock)  | Jogos na tela? $(has top s:games)$(has dock s:games)"
shot 4-jogos-na-gaveta

log "4. Módulo do Bunker desce para a barra"
M=$(ids top | awk '{print $1}')
drag $(it "$M") $(pos '[data-sort-list=dock]' right)
log "   barra: $(ids dock)"

log "5. gaveta: Jogos aparece entre os itens do Estoa?"
tap $(it s:apps); shot 5-gaveta
log "   itens do Estoa na gaveta: $(drawerx)"
log "6. sobe Camera e Jogos da gaveta"
APP=$(J "document.querySelector('[data-sort-group=drawer]').dataset.sortId")
read X Y <<< "$(pos '[data-sort-group=drawer]')"; dragzone $X $Y
read X Y <<< "$(pos '[data-sort-group=drawer-x][data-sort-id="s:games"]')"; log "   Jogos na gaveta em: $X $Y"; dragzone $X $Y
log "   itens do Estoa na gaveta depois: '$(drawerx)'"
back
shot 6-inicio-depois-da-gaveta
log "   grade: $(ids top)"
log "   barra: $(ids dock)"

log "7. app da grade vai para a parte vazia da barra"
A=$(ids top | tr ' ' '\n' | grep '^a:' | head -1)
drag $(it "$A") $(pos '[data-sort-list=dock]' right)
log "   barra: $(ids dock)"
shot 7-app-na-barra

log "8. toque no Pânico (agora na grade) abre a folha do pânico"
tap $(it s:panic); shot 8-panico
log "   folha: '$(J "(document.querySelector('.sheet-title') || {}).textContent || ''")'"
back; back   # 1º Voltar fecha o teclado, 2º fecha a folha
log "9. toque num módulo abre"
M2=$(ids top | tr ' ' '\n' | grep '^m:' | head -1)
log "   folhas abertas antes: $(J "document.querySelectorAll('.sheet').length")"
tap $(it "$M2"); sleep 2; shot 8b-modulo
log "   abriu: '$(J '(document.querySelector(".panel-title") || {}).textContent || "nenhum"')' | tela: $(J 'document.body.innerText.replace(/\s+/g, " ").slice(0, 160)')"
back
log "10. segurar e soltar um app abre o menu"
read X Y <<< "$(it "$A")"; hold $X $Y
log "   menu: '$(J "(document.querySelector('.sheet-title') || {}).textContent || ''")'"; shot 9-menu
back

TOP0=$(ids top); DOCK0=$(ids dock)
log "prefs.home: $(J 'JSON.stringify(JSON.parse(localStorage.getItem("estoa.prefs.v1")).home)')"
adb install -r "$APK" > /dev/null
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 15
shot 10-depois-de-reinstalar
TOP1=$(ids top); DOCK1=$(ids dock)
log "depois de reinstalar: grade: $TOP1"
log "depois de reinstalar: barra: $DOCK1"
[ -n "$TOP1" ] && [ "$TOP1" = "$TOP0" ] && [ "$DOCK1" = "$DOCK0" ] && log "ARRUMAÇÃO MANTIDA" || log "ARRUMAÇÃO MUDOU"
adb logcat -d | grep -iE "Uncaught|FATAL" | grep -v "JavaBinder\|clearSignatureCheck" | tail -40 > "$OUT/erros.txt"
log "erros JS: $(wc -l < "$OUT/erros.txt")"
echo fim
