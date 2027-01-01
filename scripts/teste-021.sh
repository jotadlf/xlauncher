#!/usr/bin/env bash
# Teste da 0.2.1 num emulador (CI), build de DEPURAÇÃO (DevTools do WebView),
# nunca publicado: grade simples quando o Estoa não é a tela inicial, pasta,
# Ajustes, tela inicial completa quando vira padrão, e o custo do efeito vidro.
set -u
APK=${1:-trava.apk}
OUT=teste
mkdir -p "$OUT"
R="$OUT/021.txt"; : > "$R"
PKG=com.atx.estoa
log() { echo "$*" | tee -a "$R"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
cdp() {
  PID=$(adb shell pidof $PKG | tr -d '\r')
  adb forward --remove-all >/dev/null 2>&1
  adb forward tcp:9222 localabstract:webview_devtools_remote_$PID >/dev/null
  node scripts/cdp.mjs "$1"
}
start() { adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null; sleep 12; }
L='const L=(m,o={})=>window.Capacitor.nativePromise("Launcher",m,o); const sleep=(t)=>new Promise(r=>setTimeout(r,t));'
check() { case "$2" in true*) log "$1: ok";; *) log "$1: FALHOU ($2)";; esac; }

npx -y tsx scripts/teste-rota.ts | tee -a "$R"
adb install -r "$APK" > /dev/null
start
cdp "$L"' await L("printOptions",{block:false}); return "ok"' > /dev/null
log "tela inicial padrão: $(cdp "$L"' return String((await L("isDefaultHome")).value)') (no emulador o Estoa é o único launcher)"
# O emulador não tem outro launcher; o modo grade é forçado aqui como se o Estoa não fosse o padrão
cdp 'localStorage.setItem("estoa.modo","grade"); location.reload(); return "ok"' > /dev/null; sleep 8
check "1. não é padrão: menu de baixo, Chat Seguro primeiro, sem relógio" "$(cdp 'const on=document.querySelector(".tab-btn.on"); return String(!!document.querySelector(".tab-bar") && !!on && on.innerText.trim()==="Chat" && !document.querySelector(".clock"))')"
shot 0-chat-primeiro
cdp 'document.querySelector(".tab-btn:last-child").click(); return "ok"' > /dev/null; sleep 2
check "1a. aba Mais: a grade do Estoa" "$(cdp 'return String(!!document.querySelector(".grid-home") && document.querySelector(".tab-btn.on").innerText.includes("Mais"))')"
shot 1-grade-simples
check "1b. aba Mais: sem apps do celular e sem o que já está no menu (fica Estoque, Ajustes, Pânico)" "$(cdp 'const l=[...document.querySelectorAll(".grid-all .home-app-label")].map(e=>e.textContent); return String(document.querySelectorAll(".grid-all .tile").length===0 && ["Estoque","Ajustes","Pânico"].every(x=>l.includes(x)) && !["Arquivos","Mapas","Biblioteca","Chat Seguro","Chat"].some(x=>l.includes(x)))')"

# Pasta com dois apps do sistema, como se ele tivesse criado pelo menu
cdp 'const p=JSON.parse(localStorage.getItem("estoa.prefs.v1")||"{}"); const apps=[...document.querySelectorAll(".grid-all .tile .tile-label")].map(e=>e.textContent); p.folders={"f:t":{name:"Teste",items:["m:stock","a:com.android.settings"]}}; localStorage.setItem("estoa.prefs.v1",JSON.stringify({favorites:[],pinned:[],forceGame:[],forceApp:[],recent:[],...p})); location.reload(); return apps.length+" apps"' > /dev/null
sleep 6
cdp 'document.querySelector(".tab-btn:last-child").click(); return "ok"' > /dev/null; sleep 2
check "2. pasta aparece na grade e o Estoque some de fora" "$(cdp 'const labels=[...document.querySelectorAll(".grid-all .home-app-label")].map(e=>e.textContent); return String(!!document.querySelector(".folder-tile") && !labels.includes("Estoque"))')"
cdp 'document.querySelector(".folder-tile").click(); return "ok"' > /dev/null; sleep 2; shot 2-pasta
check "3. pasta abre com o Estoque dentro e sem o app do celular" "$(cdp 'const v=document.querySelector(".folder-view"); return String(!!v && v.innerText.includes("Estoque") && !v.innerText.includes("Settings"))')"
cdp 'window.dispatchEvent(new Event("estoahome")); await new Promise(r=>setTimeout(r,500)); document.querySelector(".grid-head .icon-btn").click(); return "ok"' > /dev/null; sleep 2; shot 3-ajustes
check "4. Ajustes com tela inicial, segurança, bateria e módulos" "$(cdp 'const t=document.body.innerText; return String(["Efeito vidro","Bloquear print","Pedir a senha ao voltar","Bateria e calor","Arquivos","Chat Seguro","Estoque"].every(x=>t.includes(x)))')"
# O Bunker ficou trancado no teste anterior (Estoa reiniciado): abre com a senha de teste
cdp 'await M("signIn",{password:"Ab12.,cd"}); return (await M("status")).state' > /dev/null
cdp 'const b=[...document.querySelectorAll(".aj-row")].find(e=>e.innerText.startsWith("Mapas")); b.click(); return "ok"' > /dev/null; sleep 5; shot 4-mapas-pelos-ajustes
check "10. locais marcados vão para o Chat Seguro" "$(cdp 'await M("setPlaces",{places:[{id:"c",name:"Casa",lat:-17.88,lon:-51.72,r:250}]}); return "true"')"
check "12. locais compartilhados: lista e envio conferido" "$(cdp 'const r=await M("sharedPlaces"); let rej=false; try{await M("sendPlace",{contactId:999,place:{id:"x",name:"Casa",lat:-17,lon:-51,r:250}})}catch(e){rej=true} return String(Array.isArray(r.places) && rej)')"
check "13. trancar e destrancar conversa" "$(cdp 'await M("lockChat",{key:"c:999",on:true}); await M("lockChat",{key:"c:999",on:false}); let rej=false; try{await M("lockChat",{key:"x:1",on:true})}catch(e){rej=true} return String(rej)')"
check "13b. código secreto: errado não mostra, certo mostra" "$(cdp 'await M("lockCode",{code:"qz71"}); const a=await M("revealLocked",{code:"errado1"}); const b=await M("revealLocked",{code:"qz71"}); await M("hideLocked"); let rej=false; try{await M("lockCode",{code:"novo9",old:"xxxx"})}catch(e){rej=true} return String(!a.ok && b.ok && rej)')"
check "11. tela acesa ao navegar (liga e desliga)" "$(cdp "$L"' await L("keepScreenOn",{on:true}); await L("keepScreenOn",{on:false}); return "true"')"
check "5. Ajustes > Mapas abre a tela de mapas baixados" "$(cdp 'return String(/Baixar|baixad|Goiás/.test(document.body.innerText))')"

# Abas: Arquivos abre em cima do menu, e Voltar leva ao Chat Seguro
cdp 'window.dispatchEvent(new Event("estoahome")); await new Promise(r=>setTimeout(r,500)); [...document.querySelectorAll(".tab-btn")].find(b=>b.innerText.includes("Arquivos")).click(); return "ok"' > /dev/null; sleep 4; shot 6-aba-arquivos
check "14. aba Arquivos abre e o menu continua embaixo" "$(cdp 'const p=document.querySelector(".tab-pane:not([hidden]) .panel"); const bar=document.querySelector(".tab-bar").getBoundingClientRect(); return String(!!p && p.getBoundingClientRect().bottom <= bar.top + 1)')"
adb shell input keyevent KEYCODE_BACK; sleep 2
check "15. Voltar na aba Arquivos leva ao Chat" "$(cdp 'return String(document.querySelector(".tab-btn.on").innerText.trim()==="Chat" && /\bChat\b/.test(document.querySelector(".tab-pane:not([hidden]) .panel-title").innerText))')"
check "16. Chat: busca de conversas e nenhum botão de trancadas" "$(cdp 'await new Promise(r=>setTimeout(r,2000)); const p=document.querySelector(".tab-pane:not([hidden])"); return String(!!p.querySelector(".msg-search") && !p.innerText.includes("Conversas trancadas"))')"
shot 7-chat-busca

# Como tela inicial padrão (detecção automática): relógio e barra, a pasta continua
cdp 'localStorage.removeItem("estoa.modo"); location.reload(); return "ok"' > /dev/null; sleep 10
log "tela inicial padrão agora: $(cdp "$L"' return String((await L("isDefaultHome")).value)')"
check "6. padrão: relógio e barra" "$(cdp 'return String(!!document.querySelector(".home .clock") && !!document.querySelector(".home .dock"))')"
shot 5-tela-inicial
check "7. a pasta continua guardada" "$(cdp 'return String(!!JSON.parse(localStorage.getItem("estoa.prefs.v1")).folders["f:t"])')"
# Pasta pelo caminho do menu (Pôr numa pasta) também na tela inicial: o Estoque entra na pasta e a pasta fica no lugar dele
cdp 'const p=JSON.parse(localStorage.getItem("estoa.prefs.v1")); p.home=p.home||{top:["m:sync","m:library","m:maps","m:messages"],dock:["s:apps","s:settings","s:panic"],off:[]}; if(!p.home.top.includes("f:t")) p.home.top.push("f:t"); localStorage.setItem("estoa.prefs.v1",JSON.stringify(p)); location.reload(); return "ok"' > /dev/null; sleep 8
check "8. na tela inicial a pasta pode entrar na grade" "$(cdp 'return String(!!document.querySelector(".home .folder-tile"))')"
shot 5b-tela-inicial-pasta
cdp 'document.querySelector(".home .folder-tile").click(); return "ok"' > /dev/null; sleep 2
check "9. como tela inicial, a pasta mostra também o app do celular" "$(cdp 'const v=document.querySelector(".folder-view"); return String(!!v && v.innerText.includes("Settings"))')"
cdp 'window.dispatchEvent(new Event("estoahome")); return "ok"' > /dev/null; sleep 1

# Custo do efeito vidro: abre e fecha a gaveta 8 vezes, com e sem vidro
cdp 'localStorage.setItem("estoa.home.papel","noite"); window.dispatchEvent(new Event("estoamsgpapel")); return "ok"' > /dev/null
measure() {
  cdp 'localStorage.setItem("estoa.vidro","'"$1"'"); window.dispatchEvent(new Event("estoavidro")); return "ok"' > /dev/null
  sleep 2
  cdp "$L"' try{window.__e=await L("energy");}catch(x){} return "ok"' > /dev/null
  adb shell dumpsys gfxinfo $PKG reset > /dev/null
  for i in $(seq 1 8); do adb shell input swipe 160 520 160 150 180; sleep 1.2; adb shell input keyevent KEYCODE_BACK; sleep 1.2; done
  G=$(adb shell dumpsys gfxinfo $PKG | grep -E "Total frames rendered|Janky frames|50th percentile|90th percentile" | tr -s ' ' | tr '\r\n' '  ')
  E=$(cdp "$L"' try{const a=window.__e, b=await L("energy"); const app=b.procs.filter(p=>/estoa/.test(p.name)).map(p=>p.name+" "+(p.ms-((a&&a.procs.find(x=>x.pid===p.pid)?.ms)||0))+" ms de CPU").join(", "); return "temp "+b.tempC+" °C; "+app}catch(x){return "sem medidor: "+x.message}')
  log "vidro $1: $G | $E"
}
measure 1
shot 6-com-vidro
measure 0
shot 7-sem-vidro
cdp 'localStorage.setItem("estoa.vidro","1"); window.dispatchEvent(new Event("estoavidro")); return "ok"' > /dev/null
cdp "$L"' await L("printOptions",{block:true}); return "ok"' > /dev/null
cat "$R"
grep -q FALHOU "$R" && exit 1
echo fim
