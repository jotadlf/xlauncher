#!/usr/bin/env bash
# Teste das rotas offline (CI, emulador, build de depuração):
# baixa o pacote de rotas de Goiás e o mapa leve do Brasil pela própria tela
# (plugins do app), DESLIGA a internet do emulador e calcula rotas de carro,
# a pé e de bicicleta. Depois abre o Mapa, segura o dedo num ponto, toca em
# "Rota até aqui" e tira print (carro e a pé). Resultado em teste/rotas.txt.
set -u
APK=${1:-app-debug.apk}
OUT=teste
mkdir -p "$OUT"
R="$OUT/rotas.txt"
PKG=com.atx.estoa
log() { echo "$*" | tee -a "$R"; }
cdp() {
  PID=$(adb shell pidof $PKG | tr -d '\r')
  adb forward --remove-all >/dev/null 2>&1
  adb forward tcp:9222 localabstract:webview_devtools_remote_$PID >/dev/null
  node scripts/cdp.mjs "const P=(p,m,o={})=>window.Capacitor.nativePromise(p,m,o); $1"
}
shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "print $1"; }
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

FILES='[{name:"W55_S20.rd5",url:"https://github.com/jotadlf/xlauncher/releases/download/rotas/W55_S20.rd5"},{name:"W50_S20.rd5",url:"https://github.com/jotadlf/xlauncher/releases/download/rotas/W50_S20.rd5"},{name:"W55_S15.rd5",url:"https://github.com/jotadlf/xlauncher/releases/download/rotas/W55_S15.rd5"},{name:"W50_S15.rd5",url:"https://github.com/jotadlf/xlauncher/releases/download/rotas/W50_S15.rd5"}]'

adb install -r "$APK" | tee "$OUT/install.txt"
adb shell pm grant $PKG android.permission.ACCESS_FINE_LOCATION || true
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
# GPS do emulador em Jataí (praça central)
adb emu geo fix -51.7144 -17.8815 || true
adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 15

log "== 1. Baixar o pacote de rotas de Goiás e o mapa leve do Brasil (com internet)"
log "  rotas: $(cdp "await P('Routes','download',{id:'rotas-goias',files:$FILES}); return 'pedido'")"
log "  mapa: $(cdp "await P('Maps','download',{url:'https://github.com/jotadlf/xlauncher/releases/download/mapas/brasil.pmtiles',id:'brasil'}); return 'pedido'")"
for i in $(seq 1 150); do
  S=$(cdp "const r=await P('Routes','info'); const m=await P('Maps','info'); return (r.download?r.download.status+' '+r.download.finished+'/'+r.download.count+' '+Math.round(r.download.done/1048576)+' MB':'sem download')+' | arquivos '+r.files.length+' | mapa '+(m.maps||[]).length")
  echo "  $i: $S"
  case "$S" in *"sem download | arquivos 4 | mapa 1"*) break ;; esac
  case "$S" in *erro*) log "  ERRO no download: $S"; break ;; esac
  sleep 10
done
log "  fim do download: $S"
log "  arquivos: $(adb shell ls -l /sdcard/Android/data/$PKG/files/routing/segments/ | tr '\n' ' ')"

log "== 1a. Vários mapas juntos (como o Brasil completo, aqui só Amapá e Roraima)"
log "  $(cdp "await P('Maps','downloadMany',{id:'brasil-completo',items:[{id:'br-ap',url:'https://github.com/jotadlf/xlauncher/releases/download/mapas/br-ap.pmtiles'},{id:'br-rr',url:'https://github.com/jotadlf/xlauncher/releases/download/mapas/br-rr.pmtiles'}]}); for (let i=0;i<120;i++){const m=await P('Maps','info'); if(!m.bulk||m.bulk.status!=='baixando'&&m.bulk.status!=='pausado') return 'fim: '+JSON.stringify(m.bulk||null)+' mapas='+m.maps.map(x=>x.id).join(','); await new Promise(r=>setTimeout(r,3000));} return 'demorou'")"
log "  mapas no aparelho: $(cdp "return (await P('Maps','info')).maps.map(x=>x.id+' '+Math.round(x.size/1048576)+' MB').join(', ')")"
log "  guardar em: $(cdp "return JSON.stringify((await P('Maps','info')).storage)")"

log "== 1c. Cartão microSD: guardar Sergipe nele"
adb shell sm list-volumes all | tee -a "$R"
log "  escolher cartão: $(cdp "return JSON.stringify(await P('Maps','setStorage',{card:true}))")"
log "  $(cdp "try { await P('Maps','downloadMany',{id:'teste-cartao',items:[{id:'br-se',url:'https://github.com/jotadlf/xlauncher/releases/download/mapas/br-se.pmtiles'}]}); } catch(e) { return 'FALHOU: '+e.message; } for (let i=0;i<120;i++){const m=await P('Maps','info'); if(!m.bulk||m.bulk.status!=='baixando'&&m.bulk.status!=='pausado') return 'fim: '+JSON.stringify(m.bulk||null)+' | '+m.maps.map(x=>x.id+(x.card?' (cartão)':'')).join(', '); await new Promise(r=>setTimeout(r,3000));} return 'demorou'")"
log "  na lista depois: $(cdp "return (await P('Maps','info')).maps.map(x=>x.id+(x.card?' (cartão)':'')).join(', ')")"
log "  pasta no cartão: $(adb shell 'ls -l /storage/*-*/Android/data/com.atx.estoa/files/maps/ 2>&1' | tr '\n' ' ')"
cdp "await P('Maps','setStorage',{card:false}); return 'voltou ao celular'" | tee -a "$R"

log "== 1b. Senha do Estoa (o Bunker, onde fica o Mapa, só abre com ela)"
log "  $(cdp "await P('Messages','createAccount',{name:'Teste rotas',password:'ab12!@'}); for (let i=0;i<120;i++){const s=await P('Messages','status'); if(s.state==='running') return 'perfil pronto em '+i+' s'; await new Promise(r=>setTimeout(r,1000));} return JSON.stringify(await P('Messages','status'))")"

log "== 2. Desligar a internet do emulador"
adb shell svc wifi disable; adb shell svc data disable
adb shell cmd connectivity airplane-mode enable 2>/dev/null || adb shell settings put global airplane_mode_on 1
sleep 8
if adb shell ping -c 1 -W 3 8.8.8.8 > /dev/null 2>&1; then log "  ATENÇÃO: ainda tem internet"; else log "  sem internet: ok (ping falhou)"; fi
log "  github.com: $(adb shell 'ping -c 1 -W 3 github.com > /dev/null 2>&1 && echo responde || echo sem resposta')"

log "== 3. Rotas sem internet"
rota() { # nome perfil latA lonA latB lonB
  log "  $1 ($2): $(cdp "const t=Date.now(); try { const r=await P('Routes','route',{from:{lat:$3,lon:$4},to:{lat:$5,lon:$6},profile:'$2'}); return (r.meters/1000).toFixed(1)+' km, '+Math.round(r.seconds/60)+' min, '+(r.coords.length/2)+' pontos, motor '+r.ms+' ms, total '+(Date.now()-t)+' ms'; } catch(e) { return 'FALHOU '+(e.code||'')+' '+e.message; }")"
}
rota "Jataí → Goiânia" car -17.8815 -51.7144 -16.6869 -49.2648
rota "Jataí → Rio Verde" car -17.8815 -51.7144 -17.7923 -50.9192
rota "Goiânia → Brasília" car -16.6869 -49.2648 -15.7939 -47.8828
rota "Goiânia → Porangatu" car -16.6869 -49.2648 -13.4392 -49.1486
rota "Jataí, centro → rodoviária (a pé)" foot -17.8815 -51.7144 -17.8786 -51.7244
rota "Jataí → Lago Bonito (bicicleta)" bike -17.8815 -51.7144 -17.8650 -51.7020
rota "Fora do pacote (São Paulo)" car -17.8815 -51.7144 -23.5505 -46.6333

log "== 4. Tela: Mapa em Jataí, segurar o dedo e Rota até aqui"
cdp "localStorage.setItem('estoa.maps.view', JSON.stringify({lat:-17.8790,lon:-51.7210,zoom:14})); localStorage.setItem('estoa.maps.perfil','car'); window.dispatchEvent(new CustomEvent('estoaopen',{detail:{module:'maps'}})); return 'abriu'" | tee -a "$R"
sleep 20
shot 1-mapa
SIZE=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${SIZE%x*}; H=${SIZE#*x}
X=$((W / 2 - W / 8)); Y=$((H / 2))
adb shell input swipe $X $Y $X $Y 1200
sleep 2
shot 2-segurou
tap "Rota até aqui" 5 || log "  NÃO achou o botão Rota até aqui"
sleep 20
shot 3-rota-carro
dump; grep -oE 'text="[^"]*(min|km)[^"]*"' "$OUT/ui.xml" | head -5 | sed 's/^/  na tela: /' | tee -a "$R"
tap "A pé" 5 || true
sleep 12
shot 4-rota-a-pe
dump; grep -oE 'text="[^"]*(min|km)[^"]*"' "$OUT/ui.xml" | head -5 | sed 's/^/  na tela (a pé): /' | tee -a "$R"
tap "Fechar rota" 3 || true
tap "Baixar mapas" 5 || true
sleep 4
shot 5-baixar-mapas

adb logcat -d > "$OUT/logcat.txt"
grep -iE "chromium|Capacitor|estoa|btools|AndroidRuntime|FATAL" "$OUT/logcat.txt" | tail -300 > "$OUT/logcat-filtrado.txt"
log "fim"
