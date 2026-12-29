package com.atx.estoa.library;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import org.kiwix.libzim.DirectAccessInfo;
import org.kiwix.libzim.Entry;
import org.kiwix.libzim.Item;

/**
 * Serve o conteúdo dos ZIM em https://zim.estoa.invalid/&lt;id do livro&gt;/&lt;caminho&gt;.
 * É outra origem que a do app: as páginas do ZIM rodam num iframe sem acesso à
 * ponte nativa do Capacitor. O resto das requisições segue para o Capacitor.
 */
public class ZimWebViewClient extends BridgeWebViewClient {

    public static final String HOST = "zim.estoa.invalid";
    public static final String ORIGIN = "https://" + HOST;

    public ZimWebViewClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri u = request.getUrl();
        if (HOST.equals(u.getHost())) {
            try {
                return serve(u, request);
            } catch (Throwable e) {
                return html(500, "Erro ao ler o arquivo", "<h1>Erro ao ler o arquivo</h1><p>" + esc(String.valueOf(e.getMessage())) + "</p>");
            }
        }
        return super.shouldInterceptRequest(view, request);
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        if (HOST.equals(request.getUrl().getHost())) return false;
        return super.shouldOverrideUrlLoading(view, request);
    }

    private WebResourceResponse serve(Uri u, WebResourceRequest req) throws Exception {
        String path = u.getPath() == null ? "/" : u.getPath();
        if (path.equals("/_estoa/helper.js")) {
            return resp(200, "OK", "application/javascript", "utf-8", HELPER.getBytes(StandardCharsets.UTF_8));
        }
        String rest = path.startsWith("/") ? path.substring(1) : path;
        int slash = rest.indexOf('/');
        String id = slash < 0 ? rest : rest.substring(0, slash);
        String entryPath = slash < 0 ? "" : rest.substring(slash + 1);
        ZimStore store = ZimStore.peek();
        ZimStore.Opened o = store == null ? null : store.byId(id);
        if (o == null) return html(404, "Not Found", "<h1>Livro não encontrado</h1><p>Volte para a Biblioteca e abra de novo.</p>");

        if (entryPath.isEmpty()) {
            if (!o.archive.hasMainEntry()) return html(404, "Not Found", "<h1>Este arquivo não tem página inicial</h1><p>Use a busca.</p>");
            return redirect(id, o.archive.getMainEntry().getItem(true).getPath());
        }
        if (!o.archive.hasEntryByPath(entryPath)) {
            return html(404, "Not Found", "<h1>Página não encontrada</h1><p>" + esc(entryPath) + "</p>");
        }
        Entry e = o.archive.getEntryByPath(entryPath);
        if (e.isRedirect()) {
            String accept = header(req, "Accept");
            Item target = e.getItem(true);
            // Página: redireciona de verdade, para os links relativos funcionarem.
            if (accept != null && accept.contains("text/html")) return redirect(id, target.getPath());
            return item(o, target);
        }
        return item(o, e.getItem(false));
    }

    private WebResourceResponse item(ZimStore.Opened o, Item it) throws IOException {
        String mime = it.getMimetype();
        if (mime == null || mime.isEmpty()) mime = "application/octet-stream";
        int semi = mime.indexOf(';');
        if (semi > 0) mime = mime.substring(0, semi).trim();
        String enc = mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json") || mime.contains("xml") ? "utf-8" : null;
        long size = it.getSize();
        // Itens grandes e sem compressão (vídeo): lê direto do arquivo, sem carregar na memória.
        if (size > 2_000_000 && o.filePath != null) {
            try {
                DirectAccessInfo d = it.getDirectAccessInformation();
                if (d != null && d.filename != null && new File(d.filename).canRead()) {
                    FileInputStream in = new FileInputStream(d.filename);
                    long skipped = 0;
                    while (skipped < d.offset) {
                        long s = in.skip(d.offset - skipped);
                        if (s <= 0) break;
                        skipped += s;
                    }
                    return stream(mime, enc, new Limited(in, size), size);
                }
            } catch (Throwable ignored) { }
        }
        byte[] data = it.getData().getData();
        if ("text/html".equals(mime)) data = withHelper(data);
        return resp(200, "OK", mime, enc, data);
    }

    /** Põe o script do Estoa no fim da página (título, voltar e links externos). */
    private static byte[] withHelper(byte[] data) {
        String s = new String(data, StandardCharsets.UTF_8);
        String tag = "<script src=\"/_estoa/helper.js\"></script>";
        int i = s.toLowerCase().lastIndexOf("</body>");
        s = i >= 0 ? s.substring(0, i) + tag + s.substring(i) : s + tag;
        return s.getBytes(StandardCharsets.UTF_8);
    }

    private static String header(WebResourceRequest r, String name) {
        Map<String, String> h = r.getRequestHeaders();
        if (h == null) return null;
        for (Map.Entry<String, String> e : h.entrySet()) if (e.getKey().equalsIgnoreCase(name)) return e.getValue();
        return null;
    }

    private static String encodePath(String p) {
        StringBuilder b = new StringBuilder();
        for (String seg : p.split("/", -1)) {
            if (b.length() > 0) b.append('/');
            b.append(Uri.encode(seg));
        }
        return b.toString();
    }

    private static WebResourceResponse redirect(String id, String target) {
        String url = "/" + id + "/" + encodePath(target);
        String body = "<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"refresh\" content=\"0;url=" + esc(url) + "\">"
            + "<script>location.replace(" + jsString(url) + ")</script>";
        return resp(200, "OK", "text/html", "utf-8", body.getBytes(StandardCharsets.UTF_8));
    }

    private static WebResourceResponse html(int code, String reason, String body) {
        String page = "<!doctype html><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\">"
            + "<style>body{font-family:system-ui,sans-serif;background:#0b0b0e;color:#f2f3f5;padding:32px;line-height:1.5}h1{font-size:20px}</style>"
            + body + "<script src=\"/_estoa/helper.js\"></script>";
        return resp(code, reason, "text/html", "utf-8", page.getBytes(StandardCharsets.UTF_8));
    }

    private static Map<String, String> headers(long len) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "max-age=3600");
        h.put("Access-Control-Allow-Origin", "*");
        if (len >= 0) h.put("Content-Length", String.valueOf(len));
        return h;
    }

    private static WebResourceResponse resp(int code, String reason, String mime, String enc, byte[] data) {
        return new WebResourceResponse(mime, enc, code, reason, headers(data.length), new ByteArrayInputStream(data));
    }

    private static WebResourceResponse stream(String mime, String enc, InputStream in, long len) {
        return new WebResourceResponse(mime, enc, 200, "OK", headers(len), in);
    }

    static String esc(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    private static String jsString(String s) {
        return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("<", "\\u003c") + "\"";
    }

    /** Lê no máximo n bytes. */
    private static final class Limited extends FilterInputStream {
        private long left;
        Limited(InputStream in, long n) { super(in); left = n; }
        @Override public int read() throws IOException {
            if (left <= 0) return -1;
            int c = super.read();
            if (c >= 0) left--;
            return c;
        }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = super.read(b, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }
    }

    /** Roda dentro de cada página do ZIM. Conversa com o Estoa só por postMessage. */
    private static final String HELPER =
        "(function(){if(window.top===window)return;var P=window.parent;"
        + "function send(o){o.estoa=1;try{P.postMessage(o,'*')}catch(e){}}"
        + "send({type:'page',title:document.title,url:location.href});"
        + "document.addEventListener('click',function(e){var t=e.target;var a=t&&t.closest?t.closest('a[href]'):null;if(!a)return;"
        + "var u;try{u=new URL(a.getAttribute('href'),location.href)}catch(_){return}"
        + "if(u.origin!==location.origin){if(/^(https?|mailto|tel|geo):$/.test(u.protocol)){e.preventDefault();send({type:'external',href:u.href})}}"
        + "else if(a.target&&a.target!=='_self'){e.preventDefault();location.href=u.href}},true);"
        + "window.addEventListener('message',function(e){if(e.source!==P)return;var d=e.data||{};"
        + "if(d.estoaCmd==='back')history.back();if(d.estoaCmd==='forward')history.forward();"
        + "if(d.estoaCmd==='find'&&window.find)window.find(d.text||'');});"
        + "})();";
}
