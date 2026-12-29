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
 * Arquivo: Android/data/com.atx.estoa/files/maps/mapa.pmtiles
 */
@CapacitorPlugin(
    name = "Maps",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION })
    }
)
public class MapsPlugin extends Plugin {

    private static final String FILE = "mapa.pmtiles";
    private static final String PART = "mapa.baixando";
    private static final String PREFS = "estoa_maps";

    private final ExecutorService io = Executors.newFixedThreadPool(4);
    private final ExecutorService copier = Executors.newSingleThreadExecutor();
    private final Object lock = new Object();
    private FileChannel channel;
    private LocationListener locListener;

    private File dir() {
        File base = getContext().getExternalFilesDir(null);
        if (base == null) base = getContext().getFilesDir();
        File d = new File(base, "maps");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private File mapFile() {
        return new File(dir(), FILE);
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private void closeChannel() {
        synchronized (lock) {
            if (channel != null) {
                try {
                    channel.close();
                } catch (Exception ignored) {}
                channel = null;
            }
        }
    }

    private FileChannel openChannel() throws Exception {
        synchronized (lock) {
            if (channel == null || !channel.isOpen()) {
                channel = new RandomAccessFile(mapFile(), "r").getChannel();
            }
            return channel;
        }
    }

    // ---------- estado ----------

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        finishDownloadIfDone(r);
        File f = mapFile();
        r.put("exists", f.exists() && f.length() > 0);
        r.put("size", f.exists() ? f.length() : 0);
        r.put("path", f.getAbsolutePath());
        r.put("source", prefs().getString("source", null));
        r.put("updated", prefs().getLong("updated", 0));
        call.resolve(r);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        closeChannel();
        boolean ok = !mapFile().exists() || mapFile().delete();
        prefs().edit().remove("source").remove("updated").apply();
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
        prefs().edit().putLong("downloadId", id).putString("pendingSource", url).apply();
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
        prefs().edit().remove("downloadId").remove("pendingSource").apply();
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
            d.put("done", done);
            d.put("total", total);
            d.put("reason", reason);
            switch (status) {
                case DownloadManager.STATUS_SUCCESSFUL:
                    closeChannel();
                    File part = new File(dir(), PART);
                    File f = mapFile();
                    if (f.exists()) f.delete();
                    boolean ok = part.renameTo(f);
                    d.put("status", ok ? "ok" : "erro");
                    SharedPreferences.Editor e = prefs().edit().remove("downloadId");
                    if (ok) e.putString("source", prefs().getString("pendingSource", "download")).putLong("updated", System.currentTimeMillis());
                    e.remove("pendingSource").apply();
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
                closeChannel();
                File f = mapFile();
                if (f.exists()) f.delete();
                if (!part.renameTo(f)) throw new Exception("Não deu para salvar o mapa");
                prefs().edit().putString("source", "arquivo").putLong("updated", System.currentTimeMillis()).apply();
                JSObject r = new JSObject();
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
        final long offset = call.getLong("offset", 0L);
        final int length = call.getInt("length", 0);
        io.execute(() -> {
            try {
                FileChannel ch = openChannel();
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
        closeChannel();
    }
}
