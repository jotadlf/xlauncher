#!/usr/bin/env bash
# Teste da trava do Bunker num emulador (CI), com o build de DEPURAÇÃO (DevTools
# do WebView), nunca publicado. Cria a senha, sai e volta ao Estoa, reinicia, e
# confere se Arquivos, Biblioteca, Mapas, Estoque e Chat Seguro pedem a senha.
# Também tira prints da tela inicial com papel de parede. Senha só de teste.
set -u
APK=${1:-trava.apk}
OUT=teste
mkdir -p "$OUT"
R="$OUT/trava.txt"; : > "$R"
PKG=com.atx.estoa
PW='Ab12.,cd'
log() { echo "$*" | tee -a "$R"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
cdp() {
  PID=$(adb shell pidof $PKG | tr -d '\r')
  adb forward --remove-all >/dev/null 2>&1
  adb forward tcp:9222 localabstract:webview_devtools_remote_$PID >/dev/null
  node scripts/cdp.mjs "$1"
}
start() { adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null; sleep 12; }
leave() { adb shell am start -a android.settings.SETTINGS > /dev/null; sleep ${1:-70}; }
L='const L=(m,o={})=>window.Capacitor.nativePromise("Launcher",m,o); const sleep=(t)=>new Promise(r=>setTimeout(r,t));'
# Abre cada módulo como um toque no ícone e diz se aparece a tela da senha
OPEN="$L"' const out=[]; for (const [id,n] of [["sync","Arquivos"],["library","Biblioteca"],["maps","Mapas"],["stock","Estoque"],["messages","Chat Seguro"]]) { window.dispatchEvent(new CustomEvent("estoaopen",{detail:{module:id}})); await sleep(4500); const t=document.body.innerText; out.push(n+"="+(/Bunker está trancado|Digite a senha|crie a senha/.test(t)?"trancado":"aberto")); window.dispatchEvent(new Event("estoahome")); await sleep(800);} return out.join(" ");'
expect() { # $1 etapa, $2 esperado, $3 resultado
  case "$3" in
    *"$( [ "$2" = trancado ] && echo aberto || echo trancado )"*) log "$1: $3  (ESPERADO tudo $2) FALHOU";;
    *) log "$1: $3  (ok)";;
  esac
}

adb install -r "$APK" | tee "$OUT/install.txt"
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
start
log "print liberado para o teste: $(cdp "$L"' const r=await L("printOptions",{block:false}); return String(!r.block)')"
shot 1-inicio
log "versão: $(adb shell dumpsys package $PKG | grep -m1 versionName | tr -d ' \r')"

log "senha criada: $(cdp 'await M("createAccount",{name:"Teste",password:"'"$PW"'"}); for (let i=0;i<120;i++){const s=await M("status"); if(s.state==="running") return "ligado em "+i+" s"; await new Promise(r=>setTimeout(r,1000));} return JSON.stringify(await M("status"))')"
expect "1. logo depois da senha" aberto "$(cdp "$OPEN")"

leave 20
start
expect "2. fora 20 s e voltou" aberto "$(cdp "$OPEN")"

leave 75
start
log "padrão (senha a cada 24 h e reinício): $(cdp 'const r=await M("lockOptions",{}); return "pedir ao voltar="+r.relockOnLeave')"
expect "3. padrão, fora 75 s e voltou: continua aberto" aberto "$(cdp "$OPEN")"

log "opção ligada nos Ajustes: $(cdp 'const r=await M("lockOptions",{relockOnLeave:true}); return "pedir ao voltar="+r.relockOnLeave')"
leave 75
start
log "estado ao voltar: $(cdp 'const s=await M("status"); return s.state+" (lifecycle "+s.lifecycle+")"')"
expect "4. opção ligada, fora 75 s" trancado "$(cdp "$OPEN")"
cdp 'window.dispatchEvent(new CustomEvent("estoaopen",{detail:{module:"sync"}})); return "ok"' > /dev/null; sleep 3; shot 2-arquivos-trancado
log "senha errada: $(cdp 'try{await M("signIn",{password:"Zz99..xx"}); return "ENTROU (falha)"}catch(e){return "recusada: "+e.message}')"
log "senha certa: $(cdp 'await M("signIn",{password:"'"$PW"'"}); return (await M("status")).state')"
expect "5. depois da senha de novo" aberto "$(cdp "$OPEN")"
cdp 'await M("lockOptions",{relockOnLeave:false}); return "ok"' > /dev/null

adb shell am force-stop $PKG; sleep 3
start
cdp "$L"' await L("printOptions",{block:false}); return "ok"' > /dev/null
expect "6. Estoa reiniciado" trancado "$(cdp "$OPEN")"

# Tela inicial com papel de parede (sem print bloqueado só neste teste)
for w in noite mata cerrado; do
  cdp 'localStorage.setItem("estoa.home.papel","'"$w"'"); window.dispatchEvent(new Event("estoamsgpapel")); window.dispatchEvent(new Event("estoahome")); return "ok"' > /dev/null
  sleep 2; shot "3-inicio-$w"
done
log "print bloqueado de novo: $(cdp "$L"' const r=await L("printOptions",{block:true}); return String(r.block)')"
adb logcat -d > "$OUT/logcat.txt"
grep -iE "Bunker|Trava|AndroidRuntime|FATAL" "$OUT/logcat.txt" | tail -100 > "$OUT/logcat-filtrado.txt"
cat "$R"
grep -q FALHOU "$R" && exit 1
echo fim
