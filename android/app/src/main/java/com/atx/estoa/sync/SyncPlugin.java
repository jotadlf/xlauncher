package com.atx.estoa.sync;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.os.StatFs;
import com.getcapacitor.JSArray;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.journeyapps.barcodescanner.ScanIntentResult;
import com.journeyapps.barcodescanner.ScanOptions;
import net.lingala.zip4j.ZipFile;
import net.lingala.zip4j.exception.ZipException;
import net.lingala.zip4j.model.FileHeader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Ponte do módulo Arquivos: liga/desliga o motor, repassa chamadas
 * para a API local do Syncthing, gera e lê QR do ID do aparelho,
 * pede permissões e importa/exporta a identidade do aparelho.
 */
@CapacitorPlugin(name = "Sync")
public class SyncPlugin extends Plugin {

    /** Arquivos que definem o aparelho: com eles o ID continua o mesmo. */
    private static final String[] IDENTITY = {"cert.pem", "key.pem", "config.xml"};

    private final ExecutorService io = Executors.newFixedThreadPool(3);

    private Context ctx() {
        return getContext();
    }

    @PluginMethod
    public void info(PluginCall call) {
        Context c = ctx();
        JSObject o = new JSObject();
        o.put("available", SyncEngine.binary(c).exists());
        o.put("enabled", SyncEngine.enabled(c));
        o.put("running", SyncService.running);
        o.put("wifiOnly", SyncEngine.wifiOnly(c));
        o.put("pausedNoWifi", SyncService.pausedNoWifi);
        o.put("chargingOnly", SyncEngine.chargingOnly(c));
        o.put("pausedNoCharge", SyncService.pausedNoCharge);
        o.put("storage", hasStorage());
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        o.put("battery", pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        o.put("notifications", Build.VERSION.SDK_INT < 33
                || ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED);
        o.put("storageRoot", Environment.getExternalStorageDirectory().getAbsolutePath());
        o.put("espacoDir", new File(c.getFilesDir(), "espaco").getAbsolutePath());
        call.resolve(o);
    }

    /** % livre (0 a 100) do armazenamento onde fica o caminho, ou -1. */
    private static int freePct(String path) {
        try {
            File f = new File(path);
            while (f != null && !f.exists()) f = f.getParentFile();
            if (f == null) return -1;
            StatFs st = new StatFs(f.getAbsolutePath());
            long total = st.getTotalBytes();
            if (total <= 0) return -1;
            return (int) Math.max(0, Math.min(100, Math.round(st.getAvailableBytes() * 100.0 / total)));
        } catch (Exception e) {
            return -1;
        }
    }

    /**
     * Espaço livre deste celular: o pior armazenamento entre as pastas sincronizadas
     * (sem pastas, a memória interna). Grava um arquivo vazio "<ID>_<pct>.espaco" na
     * pasta escondida que vai para os outros Estoas. Nada mais sai do aparelho.
     */
    @PluginMethod
    public void space(PluginCall call) {
        String id = call.getString("id", "");
        if (id == null || id.isEmpty() || !id.matches("[A-Za-z0-9-]+")) {
            call.reject("ID inválido");
            return;
        }
        JSArray paths = call.getArray("paths", new JSArray());
        io.execute(() -> {
            int pct = -1;
            try {
                for (int i = 0; i < paths.length(); i++) {
                    int v = freePct(paths.getString(i));
                    if (v >= 0) pct = pct < 0 ? v : Math.min(pct, v);
                }
            } catch (Exception ignored) {
            }
            if (pct < 0) pct = freePct(Environment.getExternalStorageDirectory().getAbsolutePath());
            if (pct < 0) pct = freePct(ctx().getFilesDir().getAbsolutePath());
            if (pct < 0) {
                call.reject("Não deu para ler o armazenamento");
                return;
            }
            File dir = new File(ctx().getFilesDir(), "espaco");
            dir.mkdirs();
            String want = id + "_" + pct + ".espaco";
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) {
                String n = f.getName();
                if (n.startsWith(id + "_") && n.endsWith(".espaco") && !n.equals(want)) f.delete();
            }
            try {
                File f = new File(dir, want);
                if (!f.exists()) f.createNewFile();
            } catch (Exception e) {
                call.reject("Não deu para gravar");
                return;
            }
            JSObject r = new JSObject();
            r.put("pct", pct);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        boolean v = Boolean.TRUE.equals(call.getBoolean("value", false));
        Context c = ctx();
        SyncEngine.prefs(c).edit().putBoolean("enabled", v).apply();
        try {
            if (v) SyncService.start(c);
            else SyncService.stop(c);
            call.resolve();
        } catch (Exception e) {
            call.reject("Não consegui " + (v ? "ligar" : "desligar") + ": " + e.getMessage());
        }
    }

    @PluginMethod
    public void setWifiOnly(PluginCall call) {
        boolean v = Boolean.TRUE.equals(call.getBoolean("value", false));
        SyncEngine.prefs(ctx()).edit().putBoolean("wifiOnly", v).apply();
        SyncService.conditionsChanged(ctx());
        call.resolve();
    }

    @PluginMethod
    public void setChargingOnly(PluginCall call) {
        boolean v = Boolean.TRUE.equals(call.getBoolean("value", false));
        SyncEngine.prefs(ctx()).edit().putBoolean("chargingOnly", v).apply();
        SyncService.conditionsChanged(ctx());
        call.resolve();
    }

    /** Chamada à API REST local: { method, path, body? } -> { status, data }. */
    @PluginMethod
    public void api(PluginCall call) {
        String method = call.getString("method", "GET");
        String path = call.getString("path", "/");
        String body = call.getString("body");
        int timeout = call.getInt("timeout", 15000);
        if (path == null || !path.startsWith("/rest/")) {
            call.reject("caminho inválido");
            return;
        }
        io.execute(() -> {
            SyncEngine.Resp r = SyncEngine.request(ctx(), method, path, body, timeout);
            JSObject o = new JSObject();
            o.put("status", r.status);
            o.put("data", r.body);
            call.resolve(o);
        });
    }

    @PluginMethod
    public void qr(PluginCall call) {
        String text = call.getString("text", "");
        io.execute(() -> {
            try {
                Map<EncodeHintType, Object> hints = new HashMap<>();
                hints.put(EncodeHintType.MARGIN, 1);
                BitMatrix m = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 480, 480, hints);
                int w = m.getWidth(), h = m.getHeight();
                int[] px = new int[w * h];
                for (int y = 0; y < h; y++)
                    for (int x = 0; x < w; x++) px[y * w + x] = m.get(x, y) ? Color.BLACK : Color.WHITE;
                Bitmap b = Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888);
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                b.compress(Bitmap.CompressFormat.PNG, 100, out);
                JSObject o = new JSObject();
                o.put("dataUrl", "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                call.resolve(o);
            } catch (Exception e) {
                call.reject("QR: " + e.getMessage());
            }
        });
    }

    /** Abre a câmera para ler o QR do ID de outro aparelho. */
    @PluginMethod
    public void scan(PluginCall call) {
        ScanOptions opts = new ScanOptions()
                .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                .setPrompt("Aponte para o QR do ID do aparelho")
                .setBeepEnabled(false)
                .setOrientationLocked(false);
        startActivityForResult(call, opts.createScanIntent(getActivity()), "onScan");
    }

    @ActivityCallback
    private void onScan(PluginCall call, ActivityResult result) {
        if (call == null) return;
        ScanIntentResult r = ScanIntentResult.parseActivityResult(result.getResultCode(), result.getData());
        JSObject o = new JSObject();
        o.put("text", r.getContents());
        call.resolve(o);
    }

    @PluginMethod
    public void openStorageSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 30) {
            Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.parse("package:" + ctx().getPackageName()));
            try {
                getActivity().startActivity(i);
            } catch (Exception e) {
                getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
            }
        } else {
            ActivityCompat.requestPermissions(getActivity(), new String[]{
                    Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE}, 41);
        }
        call.resolve();
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + ctx().getPackageName()));
            getActivity().startActivity(i);
        } catch (Exception e) {
            getActivity().startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        }
        call.resolve();
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) {
            ActivityCompat.requestPermissions(getActivity(), new String[]{Manifest.permission.POST_NOTIFICATIONS}, 42);
        }
        call.resolve();
    }

    /** Últimas linhas do registro do motor, para achar problemas. */
    @PluginMethod
    public void log(PluginCall call) {
        io.execute(() -> {
            File f = SyncEngine.logFile(ctx());
            String text = "";
            if (f.exists()) {
                try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
                    long len = raf.length();
                    long from = Math.max(0, len - 20000);
                    raf.seek(from);
                    byte[] b = new byte[(int) (len - from)];
                    raf.readFully(b);
                    text = new String(b, "UTF-8");
                } catch (Exception e) {
                    text = "erro ao ler: " + e.getMessage();
                }
            }
            JSObject o = new JSObject();
            o.put("text", text);
            call.resolve(o);
        });
    }

    /**
     * Traz cert.pem, key.pem e config.xml para o Estoa, de uma pasta ou do
     * config.zip exportado pelo Syncthing-Fork (com senha, se ele tiver uma).
     * O aparelho fica com o mesmo ID e as mesmas pastas; o banco de dados é
     * refeito do zero (só reindexa, não baixa de novo).
     */
    @PluginMethod
    public void importIdentity(PluginCall call) {
        String path = call.getString("path");
        String password = call.getString("password", "");
        io.execute(() -> {
            Context c = ctx();
            File given = new File(path == null ? "" : path);
            File src = given;
            if (given.isFile() && given.getName().toLowerCase().endsWith(".zip")) {
                src = new File(c.getCacheDir(), "import-identity");
                deleteTree(src);
                //noinspection ResultOfMethodCallIgnored
                src.mkdirs();
                try {
                    ZipFile z = password == null || password.isEmpty()
                            ? new ZipFile(given) : new ZipFile(given, password.toCharArray());
                    for (String n : IDENTITY) {
                        FileHeader h = z.getFileHeader(n);
                        if (h == null) {
                            for (FileHeader x : z.getFileHeaders()) {
                                if (x.getFileName().endsWith("/" + n)) h = x;
                            }
                        }
                        if (h == null) {
                            call.reject("Faltou " + n + " dentro de " + given.getName());
                            return;
                        }
                        if (h.isEncrypted() && (password == null || password.isEmpty())) {
                            call.reject("Esse arquivo tem senha. Digite a senha da exportação do Fork.");
                            return;
                        }
                        z.extractFile(h, src.getAbsolutePath(), n);
                    }
                } catch (ZipException e) {
                    String m = String.valueOf(e.getMessage());
                    call.reject(m.toLowerCase().contains("password") ? "Senha errada." : "Não consegui abrir o zip: " + m);
                    return;
                }
            }
            for (String n : IDENTITY) {
                if (!new File(src, n).isFile()) {
                    call.reject("Faltou " + n + " em " + src.getAbsolutePath());
                    return;
                }
            }
            boolean wasEnabled = SyncEngine.enabled(c);
            SyncService.stop(c);
            for (int i = 0; i < 60 && SyncService.running; i++) sleep(250);
            if (SyncService.running) {
                call.reject("O motor não parou; tente de novo.");
                return;
            }
            File home = SyncEngine.home(c);
            File[] old = home.listFiles();
            if (old != null) {
                for (File f : old) {
                    // apaga identidade e banco antigos; mantém o registro
                    if (f.getName().equals(SyncEngine.logFile(c).getName())) continue;
                    deleteTree(f);
                }
            }
            try {
                for (String n : IDENTITY) copy(new File(src, n), new File(home, n));
            } catch (Exception e) {
                call.reject("Erro ao copiar: " + e.getMessage());
                return;
            } finally {
                if (src != given) deleteTree(src); // não deixa a chave solta no cache
            }
            if (wasEnabled) {
                try {
                    SyncService.start(c);
                } catch (Exception ignored) {
                }
            }
            call.resolve();
        });
    }

    /** Salva cert.pem, key.pem e config.xml numa pasta (cópia de segurança do aparelho). */
    @PluginMethod
    public void exportIdentity(PluginCall call) {
        String dir = call.getString("path");
        io.execute(() -> {
            File home = SyncEngine.home(ctx());
            File dst = new File(dir == null ? "" : dir);
            //noinspection ResultOfMethodCallIgnored
            dst.mkdirs();
            try {
                for (String n : IDENTITY) {
                    File f = new File(home, n);
                    if (!f.isFile()) {
                        call.reject("Ligue a sincronização uma vez antes de exportar.");
                        return;
                    }
                    copy(f, new File(dst, n));
                }
                JSObject o = new JSObject();
                o.put("path", dst.getAbsolutePath());
                call.resolve(o);
            } catch (Exception e) {
                call.reject("Erro ao exportar: " + e.getMessage());
            }
        });
    }

    private boolean hasStorage() {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        return ContextCompat.checkSelfPermission(ctx(), Manifest.permission.WRITE_EXTERNAL_STORAGE)
                == PackageManager.PERMISSION_GRANTED;
    }

    private static void copy(File from, File to) throws Exception {
        try (InputStream in = new FileInputStream(from); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        }
    }

    private static void deleteTree(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }
}
