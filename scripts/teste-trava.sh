#!/usr/bin/env bash
# Teste da trava do Bunker num emulador (CI): cria a senha, reinicia o Estoa e
# confere se Arquivos, Biblioteca, Mapas, Estoque e Mensagens pedem a senha.
# Resultado em teste/ (prints, telas e trava.txt). Senha só de teste.
set -u
APK=${1:-Estoa.apk}
OUT=teste
mkdir -p "$OUT"
PKG=com.atx.estoa
PW='Ab12.,cd'
shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "print $1"; }
dump() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null; }
has() { dump; grep -qi "$1" "$OUT/ui.xml"; }
tap() {
  for i in $(seq 1 ${2:-15}); do
    dump
    XY=$(python3 - "$1" "$OUT/ui.xml" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1].lower()
try: root = ET.parse(sys.argv[2]).getroot()
except Exception: sys.exit(0)
for n in root.iter('node'):
    t = (n.get('text') or '') + ' ' + (n.get('content-desc') or '') + ' ' + (n.get('hint') or '')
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
start() { adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null; sleep 15; }
home() { adb shell input keyevent KEYCODE_BACK; sleep 2; adb shell input keyevent KEYCODE_BACK; sleep 2; }

adb install -r "$APK" | tee "$OUT/install.txt"
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
adb logcat -c
start
shot 1-inicio

# 1. Cria a senha (abre o Bunker pela primeira vez)
tap "Mensagens" 20
sleep 4
shot 2-criar
tap "Seu nome" 10 && adb shell input text "Teste"
tap "Senha do Estoa" 10 && adb shell input text "$PW"
tap "Repita a senha" 10 && adb shell input text "$PW"
adb shell input keyevent KEYCODE_BACK; sleep 1
tap "Criar perfil" 10
for i in $(seq 1 60); do has "Tor\|Nenhum contato" && break; sleep 3; done
shot 3-mensagens-abertas
home

R="$OUT/trava.txt"; : > "$R"
check() { # $1 rótulo, $2 esperado (trancado|aberto), $3 etapa
  tap "$1" 15 > /dev/null || { echo "$3 $1: NÃO ACHOU O ÍCONE" | tee -a "$R"; return; }
  sleep 5
  if has "Bunker está trancado\|Digite a senha do Estoa"; then got=trancado; else got=aberto; fi
  shot "$3-$1"
  if [ "$got" = "$2" ]; then echo "$3 $1: $got (ok)" | tee -a "$R"; else echo "$3 $1: $got (ESPERADO $2)" | tee -a "$R"; fi
  home
}

# 2. Logo depois da senha: tudo aberto
for m in Arquivos Biblioteca Mapas Estoque Mensagens; do check "$m" aberto 4-depois-da-senha; done

# 3. Estoa reiniciado (como depois de reiniciar o celular): tudo trancado
adb shell am force-stop $PKG
sleep 3
start
for m in Arquivos Biblioteca Mapas Estoque Mensagens; do check "$m" trancado 5-reiniciado; done

# 4. Abre pela senha nos Arquivos, sai do Estoa e volta (registra o que acontece)
tap "Arquivos" 15
sleep 4
tap "Senha" 10 && adb shell input text "$PW" && adb shell input keyevent KEYCODE_ENTER
for i in $(seq 1 60); do has "Bunker está trancado\|Abrindo" || break; sleep 3; done
shot 6-arquivos-pela-senha
home
adb shell am start -a android.settings.SETTINGS > /dev/null; sleep 5
start
for m in Arquivos Mensagens; do check "$m" aberto 7-voltou; done

adb logcat -d > "$OUT/logcat.txt"
grep -iE "chromium|Capacitor|estoa|AndroidRuntime|FATAL" "$OUT/logcat.txt" | tail -300 > "$OUT/logcat-filtrado.txt"
cat "$R"
echo fim
