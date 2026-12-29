package com.atx.estoa.routing;

import android.app.ActivityManager;
import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.database.Cursor;
import android.net.Uri;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.atx.estoa.maps.Storage;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Rotas sem internet (BRouter). Pacote de rotas = alguns arquivos .rd5
 * (pedaços de 5° x 5°), baixados juntos pelo DownloadManager para
 * Android/data/com.atx.estoa/files/routing/segments/. Perfis (carro,
 * bicicleta, a pé) vêm dentro do APK (assets/brouter) e são copiados para
 * files/routing/profiles na primeira rota.
 */
@CapacitorPlugin(name = "Routes")
public class RoutesPlugin extends Plugin {

    private static final String PREFS = "estoa_routes";
    private static final String[] PROFILE_FILES = { "lookups.dat", "car-vario.brf", "trekking.brf", "hiking-mountain.brf" };
    /** Muda quando os perfis do APK mudam: força copiar de novo. */
    private static final int PROFILES_VERSION = 1;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private static final String SUB = "routing/segments";

    /** Onde os novos pedaços vão (celular ou cartão microSD, como os mapas). */
    private File segments() {
        return Storage.target(getContext(), SUB);
    }

    /** Pasta que tem os pedaços dos dois pontos (o BRouter lê de uma pasta só). */
    private File segmentsFor(double fLat, double fLon, double tLat, double tLon) {
        java.util.List<File> dirs = Storage.all(getContext(), SUB);
        for (File d : dirs) {
            if (new File(d, OfflineRouter.segmentName(fLat, fLon)).isFile() && new File(d, OfflineRouter.segmentName(tLat, tLon)).isFile()) return d;
        }
        return dirs.get(0);
    }

    private File profiles() {
        // Perfis ficam na memória interna do app (ninguém mais escreve lá)
        File d = new File(getContext().getFilesDir(), "routing-profiles");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Só nomes de pedaço do BRouter: W50_S20.rd5 etc. */
    private static boolean validName(String n) {
        return n != null && n.matches("[EW]\\d{1,3}_[NS]\\d{1,2}\\.rd5");
    }

    private synchronized void ensureProfiles() throws Exception {
        File dir = profiles();
        if (prefs().getInt("profilesVersion", 0) == PROFILES_VERSION && new File(dir, "lookups.dat").isFile()) return;
        AssetManager am = getContext().getAssets();
        for (String f : PROFILE_FILES) {
            File out = new File(dir, f);
            try (InputStream in = am.open("brouter/" + f); OutputStream os = new FileOutputStream(out)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
            }
        }
        prefs().edit().putInt("profilesVersion", PROFILES_VERSION).apply();
    }

    // ---------- estado ----------

    private JSArray listFiles() {
        JSArray a = new JSArray();
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (File d : Storage.all(getContext(), SUB)) {
          File[] fs = d.listFiles();
          if (fs == null) continue;
          for (File f : fs) {
            if (!validName(f.getName()) || f.length() == 0 || !seen.add(f.getName())) continue;
            JSObject o = new JSObject();
            o.put("name", f.getName());
            o.put("size", f.length());
            o.put("updated", f.lastModified());
            a.put(o);
          }
        }
        return a;
    }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        JSObject d = checkDownloads();
        if (d != null) r.put("download", d);
        r.put("files", listFiles());
        call.resolve(r);
    }

    /** Apaga pedaços ({names:[...]}) ou, sem nomes, todos. */
    @PluginMethod
    public void remove(PluginCall call) {
        JSArray names = call.getArray("names");
        boolean ok = true;
        for (File d : Storage.all(getContext(), SUB)) {
            File[] fs = d.listFiles();
            if (fs == null) continue;
            for (File f : fs) {
                boolean match = names == null;
                if (names != null) for (int i = 0; i < names.length(); i++) if (f.getName().equals(names.optString(i))) match = true;
                if (match && validName(f.getName())) ok &= f.delete();
            }
        }
        JSObject r = new JSObject();
        r.put("removed", ok);
        call.resolve(r);
    }

    // ---------- baixar ----------

    /** {id, files:[{name, url}], mobileData?} — baixa todos juntos. */
    @PluginMethod
    public void download(PluginCall call) {
        JSArray files = call.getArray("files");
        if (files == null || files.length() == 0) {
            call.reject("Nada para baixar");
            return;
        }
        cancelAll();
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        JSONArray jobs = new JSONArray();
        try {
            for (int i = 0; i < files.length(); i++) {
                JSONObject f = files.getJSONObject(i);
                String name = f.optString("name");
                String url = f.optString("url");
                if (!validName(name) || !url.startsWith("https://")) {
                    call.reject("Arquivo inválido: " + name);
                    cancelAll();
                    return;
                }
                File part = new File(segments(), name + ".part");
                if (part.exists()) part.delete();
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url))
                    .setTitle("Estoa: rotas offline " + (i + 1) + " de " + files.length())
                    .setDescription("Baixando o pacote de rotas para usar sem internet")
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setDestinationUri(Uri.fromFile(part))
                    .setAllowedOverMetered(call.getBoolean("mobileData", true));
                long id = dm.enqueue(req);
                JSONObject j = new JSONObject();
                j.put("dm", id);
                j.put("name", name);
                j.put("part", part.getAbsolutePath());
                jobs.put(j);
                // Grava a cada um: se o app fechar no meio, nada fica perdido
                prefs().edit().putString("jobs", jobs.toString()).putString("pack", call.getString("id", "")).apply();
            }
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelAll();
        call.resolve();
    }

    private synchronized void cancelAll() {
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        try {
            JSONArray jobs = new JSONArray(prefs().getString("jobs", "[]"));
            for (int i = 0; i < jobs.length(); i++) {
                JSONObject j = jobs.getJSONObject(i);
                if (!j.optBoolean("done")) {
                    dm.remove(j.getLong("dm"));
                    new File(j.optString("part", new File(segments(), j.getString("name") + ".part").getAbsolutePath())).delete();
                }
            }
        } catch (Exception ignored) {}
        prefs().edit().remove("jobs").remove("pack").apply();
    }

    /** Andamento somado de todos os arquivos; troca .part pelo arquivo final ao terminar. */
    private synchronized JSObject checkDownloads() {
        String raw = prefs().getString("jobs", null);
        if (raw == null) return null;
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        JSObject d = new JSObject();
        d.put("id", prefs().getString("pack", ""));
        long done = 0, total = 0;
        int ok = 0, failed = 0, paused = 0;
        try {
            JSONArray jobs = new JSONArray(raw);
            for (int i = 0; i < jobs.length(); i++) {
                JSONObject j = jobs.getJSONObject(i);
                String name = j.getString("name");
                if (j.optBoolean("done")) {
                    long sz = j.optLong("size");
                    done += sz;
                    total += sz;
                    ok++;
                    continue;
                }
                try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(j.getLong("dm")))) {
                    if (c == null || !c.moveToFirst()) {
                        failed++;
                        continue;
                    }
                    int status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    long sd = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    long st = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                    done += Math.max(0, sd);
                    total += Math.max(0, st);
                    if (status == DownloadManager.STATUS_SUCCESSFUL) {
                        File part = new File(j.optString("part", new File(segments(), name + ".part").getAbsolutePath()));
                        File f = new File(part.getParentFile(), name);
                        if (f.exists()) f.delete();
                        if (part.renameTo(f)) {
                            // O mesmo pedaço no outro lugar (celular/cartão) sai
                            for (File where : Storage.all(getContext(), SUB)) {
                                File o = new File(where, name);
                                if (!o.equals(f) && o.exists()) o.delete();
                            }
                            j.put("done", true);
                            j.put("size", f.length());
                            ok++;
                        } else failed++;
                    } else if (status == DownloadManager.STATUS_FAILED) {
                        failed++;
                        d.put("reason", c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)));
                    } else if (status == DownloadManager.STATUS_PAUSED) paused++;
                }
            }
            d.put("done", done);
            d.put("total", total);
            d.put("count", jobs.length());
            d.put("finished", ok);
            if (failed > 0) {
                d.put("status", "erro");
                cancelAll();
            } else if (ok == jobs.length()) {
                d.put("status", "ok");
                prefs().edit().remove("jobs").remove("pack").apply();
            } else {
                d.put("status", paused > 0 ? "pausado" : "baixando");
                prefs().edit().putString("jobs", jobs.toString()).apply();
            }
        } catch (Exception e) {
            d.put("status", "erro");
            d.put("error", e.getMessage());
        }
        return d;
    }

    // ---------- rota ----------

    /** {from:{lat,lon}, to:{lat,lon}, profile: car|bike|foot} */
    @PluginMethod
    public void route(PluginCall call) {
        JSObject from = call.getObject("from");
        JSObject to = call.getObject("to");
        if (from == null || to == null) {
            call.reject("Faltam os pontos");
            return;
        }
        final double fLat = from.optDouble("lat"), fLon = from.optDouble("lon");
        final double tLat = to.optDouble("lat"), tLon = to.optDouble("lon");
        if (!(Math.abs(fLat) <= 90 && Math.abs(fLon) <= 180 && Math.abs(tLat) <= 90 && Math.abs(tLon) <= 180)) {
            call.reject("Ponto inválido");
            return;
        }
        final String profile = call.getString("profile", "car").toLowerCase(Locale.ROOT);
        worker.execute(() -> {
            try {
                ensureProfiles();
                ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
                int mem = am != null ? am.getMemoryClass() : 64;
                long t0 = System.currentTimeMillis();
                OfflineRouter.Result res = OfflineRouter.route(segmentsFor(fLat, fLon, tLat, tLon), profiles(), profile, fLat, fLon, tLat, tLon, mem, 90000);
                JSObject r = new JSObject();
                JSArray coords = new JSArray();
                for (double v : res.coords) coords.put(v);
                r.put("coords", coords);
                r.put("meters", res.meters);
                r.put("seconds", res.seconds);
                r.put("ascend", res.ascend);
                r.put("profile", profile);
                r.put("ms", System.currentTimeMillis() - t0);
                call.resolve(r);
            } catch (OfflineRouter.RouteException e) {
                call.reject(e.getMessage(), e.code);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString(), "ERROR");
            }
        });
    }
}
