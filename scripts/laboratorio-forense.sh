#!/usr/bin/env bash
# Laboratório de ataque físico (CI, emulador com root): cria perfil e conversa com marcas,
# tenta senhas erradas, faz perícia na pasta do app, aperta o pânico e faz de novo.
# Build de depuração só para o laboratório: nunca é publicado.
set -u
APK=${1:-app-debug.apk}
OUT=teste
mkdir -p "$OUT"
R="$OUT/forense.txt"
PKG=com.atx.estoa
log() { echo "$*" | tee -a "$R"; }
cdp() {
  PID=$(adb shell pidof $PKG | tr -d '\r')
  adb forward --remove-all >/dev/null 2>&1
  adb forward tcp:9222 localabstract:webview_devtools_remote_$PID >/dev/null
  node scripts/cdp.mjs "$1"
}
open_app() { adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 12; }
dump() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null; }
tap() {
  for i in $(seq 1 ${2:-15}); do
    dump
    XY=$(python3 - "$1" "$OUT/ui.xml" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1].lower()
try: root = ET.parse(sys.argv[2]).getroot()
except Exception: sys.exit(0)
for n in root.iter('node'):
    t = (n.get('text') or '') + ' ' + (n.get('content-desc') or '')
    if want in t.lower():
        a, b, c, d = map(int, re.findall(r'\d+', n.get('bounds')))
        if c > a and d > b:
            print((a + c) // 2, (b + d) // 2); break
PY
)
    if [ -n "$XY" ]; then adb shell input tap $XY; echo "tocou '$1' em $XY"; return 0; fi
    sleep 2
  done
  echo "NÃO achou '$1'"; return 1
}
MARCAS="GRUPO-MARCA-K2Q MSG-MARCA-K2Q Vitima-MARCA-K2Q COPIA-MARCA-K2Q"
scan() { # $1 = nome
  rm -rf "$OUT/app-$1" && mkdir -p "$OUT/app-$1"
  adb shell "su 0 tar cf /sdcard/app.tar -C /data/data $PKG" 2>/dev/null || adb shell "tar cf /sdcard/app.tar -C /data/data $PKG"
  adb pull /sdcard/app.tar "$OUT/app-$1.tar" >/dev/null 2>&1
  tar xf "$OUT/app-$1.tar" -C "$OUT/app-$1" 2>/dev/null
  log "  arquivos na pasta do app: $(find "$OUT/app-$1" -type f | wc -l), $(du -sh "$OUT/app-$1" | cut -f1)"
  for m in $MARCAS; do
    n=$(grep -rlaF "$m" "$OUT/app-$1" 2>/dev/null | wc -l)
    u=$(grep -rlaP "$(echo -n "$m" | sed 's/./&\\x00/g')" "$OUT/app-$1" 2>/dev/null | wc -l)
    log "  '$m': $n arquivo(s) em UTF-8, $u em UTF-16"
    grep -rlaF "$m" "$OUT/app-$1" 2>/dev/null | sed 's/^/    -> /' | tee -a "$R"
  done
  for d in app_briar_db app_briar_key; do
    log "  $d: $(find "$OUT/app-$1/$PKG/$d" -type f 2>/dev/null | wc -l) arquivo(s)"
  done
  log "  chave no chip (keystore) com o nome do Estoa: $(adb shell 'grep -a -c estoa-briar-db /data/misc/keystore/persistent.sqlite 2>/dev/null' | tr -d '\r')"
  ls "$OUT/app-$1/$PKG/shared_prefs" 2>/dev/null | sed 's/^/  pref: /' | tee -a "$R"
}

adb root >/dev/null 2>&1; sleep 3
adb install -r "$APK" | tee "$OUT/install.txt"
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
adb logcat -c
open_app
log "== 1. Senha fraca recusada"
log "  abc12345: $(cdp 'return await M("createAccount",{name:"Vitima-MARCA-K2Q",password:"abc12345"}).then(()=>"ACEITOU").catch(e=>e.message)')"
log "== 2. Perfil com senha no padrão (2 números, 2 letras, 2 símbolos)"
log "  $(cdp 'await M("createAccount",{name:"Vitima-MARCA-K2Q",password:"ab12!@"}); for (let i=0;i<120;i++){const s=await M("status"); if(s.state==="running") return "running em "+i+" s"; await new Promise(r=>setTimeout(r,1000));} return JSON.stringify(await M("status"))')"
log "== 3. Conteúdo com marcas (grupo, mensagens, link do grupo, cópia)"
log "  $(cdp 'const g=await M("createGroup",{name:"GRUPO-MARCA-K2Q",contacts:[]}); for(let i=0;i<5;i++) await M("sendGroup",{group:g.id,text:"MSG-MARCA-K2Q secreta "+i}); const l=await M("groupLink",{group:g.id}); await M("copy",{text:"COPIA-MARCA-K2Q"}); const r=await M("groupMessages",{group:g.id}); return "grupo com "+r.messages.length+" mensagens; link de "+l.code.length+" letras"')"
sleep 3
adb exec-out screencap -p > "$OUT/conversa.png"
log "== 4. Perícia com o Estoa aberto e destrancado (root, pasta do app inteira)"
scan aberto
log "  logcat com marca: $(adb logcat -d | grep -cF MARCA-K2Q)"
adb logcat -d | grep -F MARCA-K2Q | cut -c1-140 | head -5 | sed 's/^/    log: /' | tee -a "$R"
log "  notificações com marca: $(adb shell dumpsys notification --noredact | grep -cF MARCA-K2Q)"
log "== 4b. Tela das Mensagens: print e miniatura dos apps recentes"
tap Mensagens 10 || true
sleep 6
log "  janela com FLAG_SECURE: $(adb shell dumpsys window windows | grep -c 'SECURE')"
adb exec-out screencap -p > "$OUT/mensagens-print.png"
log "  print da tela das Mensagens: $(stat -c %s "$OUT/mensagens-print.png") bytes"
adb shell input keyevent KEYCODE_HOME; sleep 3
adb shell input keyevent KEYCODE_APP_SWITCH; sleep 3
adb exec-out screencap -p > "$OUT/recentes.png"
adb shell input keyevent KEYCODE_HOME; sleep 2
log "  miniaturas salvas pelo sistema: $(adb shell 'ls -R /data/system_ce/0/snapshots 2>/dev/null' | grep -c '\.\(jpg\|png\|proto\)')"
log "== 5. Trancar e errar a senha"
cdp 'M("shutdown"); return "ok"' >/dev/null; sleep 8
open_app
for i in 1 2 3 4 5; do
  log "  tentativa errada $i: $(cdp 'return await M("signIn",{password:"zz99##"}).then(()=>"ENTROU").catch(e=>e.message)')"
done
log "  senha certa logo depois: $(cdp 'return await M("signIn",{password:"ab12!@"}).then(()=>"ENTROU").catch(e=>e.message)')"
log "== 6. Perícia com o Estoa trancado"
scan trancado
log "== 7. Pânico"
log "  confirmação errada: $(cdp 'return await M("panic",{confirm:"apagar",all:false}).then(()=>"APAGOU").catch(e=>e.message)')"
cdp 'M("panic",{confirm:"APAGAR",all:false}); return "apertado"' | tee -a "$R"
sleep 2
log "  tela de desinstalar aberta: $(adb shell dumpsys activity activities | grep -ci 'uninstall')"
adb exec-out screencap -p > "$OUT/desinstalar.png"
log "  processo logo após apertar: '$(adb shell pidof $PKG | tr -d '\r')'"
adb shell input keyevent KEYCODE_BACK
sleep 8
log "  processo depois do pânico: '$(adb shell pidof $PKG | tr -d '\r')' (o Android reabre a tela inicial, que é o Estoa)"
scan depois-do-panico
open_app
log "  estado ao abrir de novo: $(cdp 'return JSON.stringify(await M("status"))')"
log "  senha antiga depois do pânico: $(cdp 'return await M("signIn",{password:"ab12!@"}).then(()=>"ENTROU").catch(e=>e.message)')"
adb logcat -d > "$OUT/logcat.txt"
log "  logcat com marca no fim: $(grep -cF MARCA-K2Q "$OUT/logcat.txt")"
rm -f "$OUT"/app-*.tar
exit 0
