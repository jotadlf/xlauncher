#!/usr/bin/env bash
# Medição de bateria do Estoa num emulador (CI). Mesmo roteiro para cada APK:
# Mensagens ligadas (Tor), Arquivos ligado (Syncthing), GPS do Mapa ligado,
# tela de Arquivos aberta; tira da tomada, apaga a tela e mede por $MIN minutos.
# Uso: teste-bateria.sh <apk> <nome> [economico]
# Build de DEPURAÇÃO só daqui (DevTools do WebView), nunca publicado.
set -u
APK=$1
NOME=$2
MODO=${3:-padrao}
MIN=${MIN:-6}
OUT=teste
mkdir -p "$OUT"
R="$OUT/bateria-$NOME.txt"
: > "$R"
PKG=com.atx.estoa
log() { echo "$*" | tee -a "$R"; }
cdp() {
  PID=$(adb shell pidof $PKG | tr -d '\r')
  adb forward --remove-all >/dev/null 2>&1
  adb forward tcp:9222 localabstract:webview_devtools_remote_$PID >/dev/null
  node scripts/cdp.mjs "$1"
}
dump() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null; }
tap() {
  for i in $(seq 1 ${2:-10}); do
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
    if [ -n "$XY" ]; then adb shell input tap $XY; return 0; fi
    sleep 2
  done
  return 1
}
# CPU (tiques de 10 ms) de todos os processos do app: Java, Syncthing, Tor e a tela (WebView).
APPUSER=""
ticks() {
  adb shell "for p in /proc/[0-9]*; do u=\$(stat -c %U \$p 2>/dev/null); case \"\$u\" in $APPUSER|u0_i*) cat \$p/stat 2>/dev/null; echo;; esac; done" \
    | python3 -c '
import sys, re
tot = {}
for line in sys.stdin:
    m = re.match(r"(\d+) \((.*)\) (.*)", line.strip())
    if not m: continue
    f = m.group(3).split()
    name = m.group(2)
    tot[m.group(1) + ":" + name] = int(f[11]) + int(f[12])
for k, v in tot.items(): print(k, v)
'
}
diffticks() { # $1 antes, $2 depois -> por nome
  python3 - "$1" "$2" <<'PY'
import sys
def rd(p):
    d = {}
    for l in open(p):
        k, v = l.rsplit(' ', 1); d[k] = int(v)
    return d
a, b = rd(sys.argv[1]), rd(sys.argv[2])
by = {}
for k, v in b.items():
    name = k.split(':', 1)[1]
    if 'sandboxed' in name or 'webview' in name: name = 'tela (WebView)'
    by[name] = by.get(name, 0) + v - a.get(k, 0)
total = sum(by.values())
for n, v in sorted(by.items(), key=lambda x: -x[1]):
    if v > 0: print(f"    {n}: {v/100:.1f} s de CPU")
print(f"  CPU total: {total/100:.1f} s")
PY
}

log "=== $NOME ($MODO) ==="
adb uninstall $PKG >/dev/null 2>&1
adb install -r "$APK" > "$OUT/install-$NOME.txt"
for p in POST_NOTIFICATIONS ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION; do adb shell pm grant $PKG android.permission.$p 2>/dev/null; done
adb shell appops set $PKG MANAGE_EXTERNAL_STORAGE allow
adb shell dumpsys deviceidle whitelist +$PKG >/dev/null
adb emu geo fix -51.72 -17.88 >/dev/null 2>&1
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 15
APPUSER=$(adb shell "stat -c %U /data/data/$PKG" | tr -d '\r')
log "  usuário do app: $APPUSER"
log "  Mensagens: $(cdp 'await M("createAccount",{name:"Teste",password:"ab12!@"}); for (let i=0;i<150;i++){const s=await M("status"); if(s.state==="running") return "ligada em "+i+" s"; await new Promise(r=>setTimeout(r,1000));} return JSON.stringify(await M("status"))')"
log "  Arquivos: $(cdp 'const S=(m,o={})=>window.Capacitor.nativePromise("Sync",m,o); await S("setEnabled",{value:true}); for(let i=0;i<60;i++){const x=await S("info"); if(x.running) return "ligado em "+i+" s"; await new Promise(r=>setTimeout(r,1000));} return JSON.stringify(await S("info"))')"
sleep 20
log "  motor do Syncthing agora: $(cdp 'const x=await window.Capacitor.nativePromise("Sync","info",{}); return "rodando="+x.running')"
log "  registro do Syncthing (fim):"
adb shell run-as $PKG tail -n 12 files/syncthing/estoa-syncthing.log 2>&1 | cut -c1-160 | sed 's/^/    /' | tee -a "$R"
adb shell ps -A -o USER,PID,NAME | grep -E "$APPUSER" | sed 's/^/    proc: /' | tee -a "$R"
if [ "$MODO" = economico ]; then
  log "  opções: $(cdp 'const a=await M("setTorPower",{onlyCharging:true}); await window.Capacitor.nativePromise("Sync","setChargingOnly",{value:true}); return "Tor só na tomada="+a.onlyCharging+", Arquivos só na tomada=true"')"
fi
log "  GPS do Mapa: $(cdp 'const r=await window.Capacitor.nativePromise("Maps","startLocation",{}); return JSON.stringify(r)')"
tap Arquivos && log "  tela: Arquivos aberta" || log "  tela: inicial (não achei Arquivos)"
sleep 5
# espera o Tor conectar (até 3 min), para medir com tudo de pé
log "  Tor: $(cdp 'for(let i=0;i<180;i++){const s=await M("status"); if(s.tor==="ACTIVE") return "conectado em "+i+" s"; await new Promise(r=>setTimeout(r,1000));} const s=await M("status"); return "estado "+s.tor')"
adb exec-out screencap -p > "$OUT/$NOME-tela.png"
log "  medidor Bateria e calor: $(cdp 'try{const e=await window.Capacitor.nativePromise("Launcher","energy",{}); await window.Capacitor.nativePromise("Launcher","setTela60",{value:true}); const e2=await window.Capacitor.nativePromise("Launcher","energy",{}); return "temp="+e.tempC+" hz="+e.hz+" -> com 60 Hz: hz="+e2.hz+" tela60="+e2.tela60+"; processos: "+e.procs.map(p=>p.name).join(",")}catch(x){return "sem medidor ("+x.message+")"}')"

adb shell dumpsys battery unplug
sleep 10
log "  Tor fora da tomada: $(cdp 'await new Promise(r=>setTimeout(r,8000)); const s=await M("status"); return s.tor+(s.torReasons?" (motivo "+s.torReasons+")":"")')"
cdp 'window.__chamadas=0; const t=window.Capacitor.toNative; window.Capacitor.toNative=(...a)=>{window.__chamadas++; return t(...a)}; return "ok"' >/dev/null
adb shell dumpsys batterystats --reset >/dev/null
ticks > "$OUT/t0-$NOME.txt"
adb shell input keyevent KEYCODE_SLEEP
log "  tela apagada, fora da tomada, medindo $MIN min…"
sleep $((MIN * 60))
ticks > "$OUT/t1-$NOME.txt"
log "  CPU com a tela apagada ($MIN min):"
diffticks "$OUT/t0-$NOME.txt" "$OUT/t1-$NOME.txt" | tee -a "$R"
log "  chamadas da tela para o Android com a tela apagada: $(cdp 'return String(window.__chamadas)')"
log "  travas de energia (wakelocks) ativas agora:"
adb shell dumpsys power | grep -iE "PARTIAL_WAKE_LOCK" | grep -i "$APPUSER\|estoa\|Tor\|uid=$(adb shell id -u $APPUSER 2>/dev/null | tr -d '\r')" | sed 's/^ */    /' | tee -a "$R"
UID_N=$(adb shell dumpsys package $PKG | grep -m1 -oE 'userId=[0-9]+' | cut -d= -f2)
log "  uid $UID_N"
adb shell dumpsys power | grep -E "PARTIAL_WAKE_LOCK" | grep -E "uid=$UID_N|ws=.*$UID_N" | sed 's/^ */    /' | tee -a "$R"
log "  GPS pedido pelo Estoa agora:"
adb shell dumpsys location | grep -iE "$PKG|$UID_N" | grep -iE "request|gps|network|fused" | head -8 | sed 's/^ */    /' | tee -a "$R"
log "  trava de multicast do Wi-Fi:"
adb shell dumpsys wifi | grep -iE "multicast" | head -5 | sed 's/^ */    /' | tee -a "$R"
log "  alarmes do Estoa:"
adb shell dumpsys alarm | grep -A1 -E "$PKG" | grep -E "type=|when|repeatInterval|tag" | head -6 | sed 's/^ */    /' | tee -a "$R"
adb shell dumpsys batterystats > "$OUT/batterystats-$NOME.txt"
log "  batterystats (uid do Estoa):"
python3 - "$OUT/batterystats-$NOME.txt" "$UID_N" <<'PY' | tee -a "$R"
import sys, re
txt = open(sys.argv[1], errors='replace').read()
uid = int(sys.argv[2]); app = uid - 10000
tag = f"u0a{app}"
lines = txt.splitlines()
# Consumo estimado
for l in lines:
    if re.search(rf"\bUID {tag}\b|\bUid {tag}\b", l) and ('mAh' in l or ':' in l):
        print("    " + l.strip()[:220])
# Bloco do uid
start = None
for i, l in enumerate(lines):
    if re.match(rf"\s*{tag}:\s*$", l): start = i
if start is not None:
    for l in lines[start + 1:start + 60]:
        if re.match(r"\s{2}\S", l) and not l.startswith('    '): break
        s = l.strip()
        if re.search(r"Wake lock|Total cpu|Cpu|Wifi|Mobile|Sensor|Foreground|Proc |Wakeup alarm|Total running|Network", s):
            print("    " + s[:200])
PY
adb shell input keyevent KEYCODE_WAKEUP
adb shell dumpsys battery reset
adb uninstall $PKG >/dev/null 2>&1
log ""
