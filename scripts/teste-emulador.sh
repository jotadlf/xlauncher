#!/usr/bin/env bash
# Teste do Estoa num emulador Android (CI): instala o APK, abre Mapas,
# baixa o mapa de Goiás, busca Jataí e tira prints. Resultado em teste/.
set -u
APK=${1:-Estoa.apk}
OUT=teste
mkdir -p "$OUT"
PKG=com.atx.estoa
shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "print $1"; }
dump() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null; }
# toca no primeiro elemento cujo texto/descrição contém $1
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

adb install -r "$APK" | tee "$OUT/install.txt"
adb shell pm grant $PKG android.permission.ACCESS_FINE_LOCATION || true
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 15
shot 1-inicio
tap "Mapas" 20 || true
sleep 5
shot 2-mapas
# sem mapa no aparelho, abre a lista de mapas
tap "Goiás e DF" 5 > /dev/null || true
dump; cp "$OUT/ui.xml" "$OUT/ui-lista.xml"
# botão Baixar da linha do Goiás: o primeiro "Baixar" depois de "Goiás e DF" na tela
python3 - "$OUT/ui.xml" > "$OUT/baixar.txt" <<'PY'
import re, sys, xml.etree.ElementTree as ET
nodes = list(ET.parse(sys.argv[1]).getroot().iter('node'))
seen = False
for n in nodes:
    t = (n.get('text') or '') + (n.get('content-desc') or '')
    if 'Goiás e DF' in t: seen = True
    if seen and t.strip() == 'Baixar':
        a, b, c, d = map(int, re.findall(r'\d+', n.get('bounds'))); print((a + c) // 2, (b + d) // 2); break
PY
cat "$OUT/baixar.txt"
[ -s "$OUT/baixar.txt" ] && adb shell input tap $(cat "$OUT/baixar.txt")
sleep 10
shot 3-baixando
# espera o download (até 15 min)
for i in $(seq 1 90); do
  SZ=$(adb shell "ls -l /sdcard/Android/data/$PKG/files/maps/ 2>/dev/null" | tee "$OUT/maps-dir.txt" | grep -c 'goias.pmtiles')
  [ "$SZ" -gt 0 ] && break
  sleep 10
done
cat "$OUT/maps-dir.txt"
sleep 3
tap "Ver mapa" 10 || true
sleep 20
shot 4-mapa-goias
tap "Buscar" 5 || true
adb shell input text "Jatai"
sleep 3
shot 5-busca
tap "Cidade" 5 || true
sleep 15
shot 6-jatai
# aproxima mais (duas vezes +)
tap "Aproximar" 3 || true; sleep 2; tap "Aproximar" 3 || true
sleep 15
shot 7-jatai-ruas
adb logcat -d > "$OUT/logcat.txt"
grep -iE "chromium|Capacitor|estoa|AndroidRuntime|FATAL" "$OUT/logcat.txt" | tail -300 > "$OUT/logcat-filtrado.txt"
echo fim
