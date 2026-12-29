// Laboratório: roda JavaScript na tela do Estoa (build de depuração) pelo DevTools do WebView.
// Uso: node scripts/cdp.mjs 'return await M("status")'
const body = process.argv[2];
const list = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = list.find((p) => p.type === 'page' && p.url.startsWith('https://localhost')) ?? list[0];
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
const expr = `(async () => {
  const M = (m, o = {}) => window.Capacitor.nativePromise('Messages', m, o);
  try { ${body} } catch (e) { return 'ERRO: ' + (e && e.message ? e.message : String(e)); }
})()`;
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } }));
const t = setTimeout(() => { console.log('TEMPO ESGOTADO'); process.exit(2); }, 240000);
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id !== 1) return;
  clearTimeout(t);
  const v = m.result?.result?.value;
  console.log(typeof v === 'string' ? v : JSON.stringify(v ?? m.result));
  process.exit(0);
};
