package com.atx.estoa.stock;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * Estoque da casa: cada aparelho grava estoque-<aparelho>.json numa pasta do
 * próprio app, que o motor de sincronização (Syncthing embutido) pode
 * compartilhar sem pedir acesso a todos os arquivos.
 *
 * Pasta: Android/data/com.atx.estoa/files/estoque
 */
@CapacitorPlugin(name = "Stock")
public class StockPlugin extends Plugin {

    private static final Pattern NAME = Pattern.compile("^estoque-[a-z0-9]{6,16}\\.json$");
    private static final long MAX = 4L * 1024 * 1024;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    private File dir() {
        File base = getContext().getExternalFilesDir(null);
        if (base == null) base = getContext().getFilesDir();
        File d = new File(base, "estoque");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    @PluginMethod
    public void dir(PluginCall call) {
        JSObject r = new JSObject();
        r.put("path", dir().getAbsolutePath());
        call.resolve(r);
    }

    @PluginMethod
    public void readAll(PluginCall call) {
        io.execute(() -> {
            try {
                JSArray files = new JSArray();
                File[] list = dir().listFiles();
                if (list != null) {
                    for (File f : list) {
                        String n = f.getName();
                        // inclui cópias de conflito do Syncthing (estoque-x.sync-conflict-....json)
                        if (!f.isFile() || !n.startsWith("estoque-") || !n.endsWith(".json") || f.length() > MAX) continue;
                        JSObject o = new JSObject();
                        o.put("name", n);
                        o.put("text", read(f));
                        files.put(o);
                    }
                }
                JSObject r = new JSObject();
                r.put("files", files);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Não consegui ler a pasta do Estoque: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void write(PluginCall call) {
        String name = call.getString("name", "");
        String text = call.getString("text", "");
        if (!NAME.matcher(name).matches()) {
            call.reject("Nome de arquivo inválido");
            return;
        }
        io.execute(() -> {
            File d = dir();
            // prefixo e sufixo que o Syncthing ignora enquanto o arquivo é escrito
            File tmp = new File(d, ".syncthing." + name + ".tmp");
            File dst = new File(d, name);
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            } catch (IOException e) {
                tmp.delete();
                call.reject("Não consegui salvar o Estoque: " + e.getMessage());
                return;
            }
            if (!tmp.renameTo(dst)) {
                dst.delete();
                if (!tmp.renameTo(dst)) {
                    tmp.delete();
                    call.reject("Não consegui salvar o Estoque");
                    return;
                }
            }
            call.resolve();
        });
    }

    private static String read(File f) throws IOException {
        byte[] buf = new byte[(int) f.length()];
        try (FileInputStream in = new FileInputStream(f)) {
            int off = 0;
            while (off < buf.length) {
                int n = in.read(buf, off, buf.length - off);
                if (n < 0) break;
                off += n;
            }
        }
        return new String(buf, StandardCharsets.UTF_8);
    }
}
