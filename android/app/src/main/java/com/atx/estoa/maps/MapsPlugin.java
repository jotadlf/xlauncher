package com.atx.estoa.maps;

import android.Manifest;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Looper;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Mapas offline: guarda um arquivo PMTiles no aparelho, entrega pedaços dele
 * para o MapLibre (na interface) e lê o GPS sem internet e sem Google.
 *
 * Arquivos: Android/data/com.atx.estoa/files/maps/<id>.pmtiles (um por mapa:
 * goias, mundo, br-sp...). A interface junta todos num mapa só.
 */
@CapacitorPlugin(
    name = "Maps",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION })
    }
)
public class MapsPlugin extends Plugin {

    private static final String OLD_FILE = "mapa.pmtiles";
    private static final String PART = "mapa.baixando";
    private static final String PREFS = "estoa_maps";

    private final ExecutorService io = Executors.newFixedThreadPool(4);
    private final ExecutorService copier = Executors.newSingleThreadExecutor();
    private final Object lock = new Object();
    private final java.util.Map<String, FileChannel> channels = new java.util.HashMap<>();
    private LocationListener locListener;

    private File dir() {
        File base = getContext().getExternalFilesDir(null);
        if (base == null) base = getContext().getFilesDir();
        File d = new File(base, "maps");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private static String cleanId(String id) {
        if (id == null) return "goias";
        String c = id.toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9_-]", "-").replaceAll("-+", "-");
        c = c.replaceAll("^-|-$", "");
        return c.isEmpty() ? "mapa" : c;
    }

    private File mapFile(String id) {
        return new File(dir(), cleanId(id) + ".pmtiles");
    }

    @Override
    public void load() {
        // Versão antiga guardava um mapa só (Goiás) como mapa.pmtiles
        File old = new File(dir(), OLD_FILE);
        if (old.exists() && !mapFile("goias").exists()) old.renameTo(mapFile("goias"));
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private void closeChannel(String id) {
        synchronized (lock) {
            FileChannel ch = channels.remove(cleanId(id));
            if (ch != null) {
                try {
                    ch.close();
                } catch (Exception ignored) {}
            }
        }
    }

    private void closeAll() {
        synchronized (lock) {
            for (FileChannel ch : channels.values()) {
                try {
                    ch.close();
                } catch (Exception ignored) {}
            }
            channels.clear();
        }
    }

    private FileChannel openChannel(String id) throws Exception {
        synchronized (lock) {
            String k = cleanId(id);
            FileChannel ch = channels.get(k);
            if (ch == null || !ch.isOpen()) {
                ch = new RandomAccessFile(mapFile(k), "r").getChannel();
                channels.put(k, ch);
            }
            return ch;
        }
    }

    private com.getcapacitor.JSArray listMaps() {
        com.getcapacitor.JSArray a = new com.getcapacitor.JSArray();
        File[] fs = dir().listFiles();
        if (fs == null) return a;
        for (File f : fs) {
            String n = f.getName();
            if (!n.endsWith(".pmtiles") || f.length() == 0) continue;
            JSObject o = new JSObject();
            o.put("id", n.substring(0, n.length() - 8));
            o.put("size", f.length());
            o.put("updated", f.lastModified());
            a.put(o);
        }
        return a;
    }

    // ---------- estado ----------

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        finishDownloadIfDone(r);
        com.getcapacitor.JSArray maps = listMaps();
        long total = 0;
        long updated = 0;
        for (int i = 0; i < maps.length(); i++) {
            org.json.JSONObject o = maps.optJSONObject(i);
            if (o == null) continue;
            total += o.optLong("size");
            updated = Math.max(updated, o.optLong("updated"));
        }
        r.put("exists", maps.length() > 0);
        r.put("size", total);
        r.put("maps", maps);
        r.put("path", dir().getAbsolutePath());
        r.put("updated", updated);
        call.resolve(r);
    }

    /** Apaga um mapa ({id}) ou, sem id, todos. */
    @PluginMethod
    public void remove(PluginCall call) {
        String id = call.getString("id");
        boolean ok = true;
        if (id != null) {
            closeChannel(id);
            File f = mapFile(id);
            ok = !f.exists() || f.delete();
        } else {
            closeAll();
            File[] fs = dir().listFiles();
            if (fs != null) for (File f : fs) if (f.getName().endsWith(".pmtiles")) ok &= f.delete();
        }
        JSObject r = new JSObject();
        r.put("removed", ok);
        call.resolve(r);
    }

    // ---------- baixar ----------

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Endereço inválido");
            return;
        }
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        long old = prefs().getLong("downloadId", -1);
        if (old >= 0) dm.remove(old);
        File part = new File(dir(), PART);
        if (part.exists()) part.delete();
        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url))
            .setTitle("Estoa: mapa offline")
            .setDescription("Baixando o mapa para usar sem internet")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationUri(Uri.fromFile(part))
            .setAllowedOverMetered(call.getBoolean("mobileData", true));
        long id = dm.enqueue(req);
        prefs().edit().putLong("downloadId", id).putString("pendingSource", url).putString("pendingId", cleanId(call.getString("id", "goias"))).apply();
        JSObject r = new JSObject();
        r.put("id", id);
        call.resolve(r);
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        long id = prefs().getLong("downloadId", -1);
        if (id >= 0) {
            DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            dm.remove(id);
        }
        new File(dir(), PART).delete();
        prefs().edit().remove("downloadId").remove("pendingSource").remove("pendingId").apply();
        call.resolve();
    }

    /** Põe em r o andamento do download; se terminou, troca o arquivo do mapa. */
    private void finishDownloadIfDone(JSObject r) {
        long id = prefs().getLong("downloadId", -1);
        if (id < 0) return;
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        JSObject d = new JSObject();
        try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(id))) {
            if (c == null || !c.moveToFirst()) {
                prefs().edit().remove("downloadId").apply();
                return;
            }
            int status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            long done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
            long total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
            int reason = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
            String pid = prefs().getString("pendingId", "goias");
            d.put("id", pid);
            d.put("done", done);
            d.put("total", total);
            d.put("reason", reason);
            switch (status) {
                case DownloadManager.STATUS_SUCCESSFUL:
                    closeChannel(pid);
                    File part = new File(dir(), PART);
                    File f = mapFile(pid);
                    if (f.exists()) f.delete();
                    boolean ok = part.renameTo(f);
                    d.put("status", ok ? "ok" : "erro");
                    prefs().edit().remove("downloadId").remove("pendingSource").remove("pendingId").apply();
                    break;
                case DownloadManager.STATUS_FAILED:
                    d.put("status", "erro");
                    prefs().edit().remove("downloadId").apply();
                    dm.remove(id);
                    break;
                case DownloadManager.STATUS_PAUSED:
                    d.put("status", "pausado");
                    break;
                default:
                    d.put("status", "baixando");
            }
        } catch (Exception ex) {
            d.put("status", "erro");
            d.put("error", ex.getMessage());
        }
        r.put("download", d);
    }

    // ---------- escolher um arquivo .pmtiles ----------

    @PluginMethod
    public void pickFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        startActivityForResult(call, i, "pickResult");
    }

    @ActivityCallback
    private void pickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (data == null || data.getData() == null) {
            call.reject("Nenhum arquivo escolhido", "CANCELED");
            return;
        }
        Uri uri = data.getData();
        String name = null;
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) name = c.getString(0);
        } catch (Exception ignored) {}
        if (name == null) name = "mapa";
        if (name.toLowerCase(java.util.Locale.ROOT).endsWith(".pmtiles")) name = name.substring(0, name.length() - 8);
        final String pickedId = cleanId(name);
        copier.execute(() -> {
            File part = new File(dir(), PART + ".copia");
            try (InputStream in = getContext().getContentResolver().openInputStream(uri); FileOutputStream out = new FileOutputStream(part)) {
                if (in == null) throw new Exception("Não deu para abrir o arquivo");
                byte[] buf = new byte[1 << 20];
                long total = 0;
                long last = 0;
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    total += n;
                    if (total - last > (8 << 20)) {
                        last = total;
                        JSObject ev = new JSObject();
                        ev.put("done", total);
                        notifyListeners("copyProgress", ev);
                    }
                }
                out.getFD().sync();
                // PMTiles v3 começa com "PMTiles" e o byte 3
                try (RandomAccessFile raf = new RandomAccessFile(part, "r")) {
                    byte[] magic = new byte[8];
                    raf.readFully(magic);
                    if (!new String(magic, 0, 7, "US-ASCII").equals("PMTiles")) throw new Exception("Esse arquivo não é um mapa PMTiles");
                }
                closeChannel(pickedId);
                File f = mapFile(pickedId);
                if (f.exists()) f.delete();
                if (!part.renameTo(f)) throw new Exception("Não deu para salvar o mapa");
                JSObject r = new JSObject();
                r.put("id", pickedId);
                r.put("size", f.length());
                call.resolve(r);
            } catch (Exception e) {
                part.delete();
                call.reject(e.getMessage() != null ? e.getMessage() : "Erro ao copiar");
            }
        });
    }

    // ---------- ler pedaços do mapa (MapLibre/PMTiles) ----------

    @PluginMethod
    public void read(PluginCall call) {
        // call.getLong só aceita Long: um número pequeno vem como Integer e virava 0,
        // e o mapa lia sempre o começo do arquivo (mapa vazio). optLong aceita qualquer número.
        final long offset = call.getData().optLong("offset", 0L);
        final int length = (int) call.getData().optLong("length", 0L);
        final String id = call.getString("id", "goias");
        io.execute(() -> {
            try {
                FileChannel ch = openChannel(id);
                long size = ch.size();
                int len = (int) Math.max(0, Math.min(length, size - offset));
                ByteBuffer buf = ByteBuffer.allocate(len);
                long pos = offset;
                while (buf.hasRemaining()) {
                    int n = ch.read(buf, pos);
                    if (n < 0) break;
                    pos += n;
                }
                JSObject r = new JSObject();
                r.put("data", Base64.encodeToString(buf.array(), 0, buf.position(), Base64.NO_WRAP));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Erro ao ler o mapa");
            }
        });
    }

    // ---------- GPS (LocationManager: funciona sem internet e sem Google) ----------

    @PluginMethod
    public void startLocation(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "locationPerm");
            return;
        }
        beginLocation(call);
    }

    @PermissionCallback
    private void locationPerm(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) beginLocation(call);
        else call.reject("Permissão de localização negada", "DENIED");
    }

    @SuppressWarnings("MissingPermission")
    private void beginLocation(PluginCall call) {
        LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        stopUpdates(lm);
        locListener = new LocationListener() {
            @Override
            public void onLocationChanged(Location l) {
                JSObject ev = new JSObject();
                ev.put("lat", l.getLatitude());
                ev.put("lon", l.getLongitude());
                ev.put("accuracy", l.hasAccuracy() ? l.getAccuracy() : null);
                ev.put("heading", l.hasBearing() ? l.getBearing() : null);
                ev.put("speed", l.hasSpeed() ? l.getSpeed() : null);
                ev.put("provider", l.getProvider());
                ev.put("time", l.getTime());
                notifyListeners("location", ev);
            }

            @Override
            public void onStatusChanged(String p, int s, Bundle b) {}

            @Override
            public void onProviderEnabled(String p) {}

            @Override
            public void onProviderDisabled(String p) {}
        };
        boolean gps = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
        boolean net = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        try {
            if (gps) lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, locListener, Looper.getMainLooper());
            if (net) lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 3000, 0, locListener, Looper.getMainLooper());
            Location best = null;
            for (String p : lm.getProviders(true)) {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            }
            if (best != null) locListener.onLocationChanged(best);
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        JSObject r = new JSObject();
        r.put("gps", gps);
        r.put("network", net);
        call.resolve(r);
    }

    private void stopUpdates(LocationManager lm) {
        if (locListener != null) {
            lm.removeUpdates(locListener);
            locListener = null;
        }
    }

    @PluginMethod
    public void stopLocation(PluginCall call) {
        stopUpdates((LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE));
        call.resolve();
    }

    @PluginMethod
    public void openLocationSettings(PluginCall call) {
        Intent i = new Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        stopUpdates((LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE));
        closeAll();
    }
}
