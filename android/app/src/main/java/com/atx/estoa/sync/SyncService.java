package com.atx.estoa.sync;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import com.atx.estoa.MainActivity;
import java.io.File;
import java.util.Map;

/**
 * Serviço em primeiro plano que mantém o Syncthing rodando,
 * mesmo com a tela desligada. Reinicia o motor quando ele pede
 * (código 3) ou quando cai, e pausa as conexões fora do Wi-Fi
 * se a opção "Só no Wi-Fi" estiver ligada.
 */
public class SyncService extends Service {

    public static final String ACTION_START = "com.atx.estoa.sync.START";
    public static final String ACTION_STOP = "com.atx.estoa.sync.STOP";
    public static final String ACTION_CONDITIONS = "com.atx.estoa.sync.CONDITIONS";

    private static final String TAG = "EstoaSync";
    private static final String CHANNEL = "sync";
    private static final int NOTIF_ID = 2;

    /** Lido pela interface: o processo está de pé? */
    public static volatile boolean running = false;
    /** Lido pela interface: conexões pausadas por falta de Wi-Fi. */
    public static volatile boolean pausedNoWifi = false;
    /** Lido pela interface: conexões pausadas porque está fora da tomada. */
    public static volatile boolean pausedNoCharge = false;

    private volatile boolean wanted = false;
    private volatile Process proc;
    private Thread loop;
    private ConnectivityManager.NetworkCallback netCb;
    private WifiManager.MulticastLock mcast;
    private volatile boolean onWifi = true;
    private volatile boolean charging = true;
    private BroadcastReceiver powerRx;
    private volatile Boolean lastAllowed = null;

    public static void start(Context c) {
        Intent i = new Intent(c, SyncService.class).setAction(ACTION_START);
        c.startForegroundService(i);
    }

    public static void stop(Context c) {
        if (!running && !isWanted) return;
        c.startService(new Intent(c, SyncService.class).setAction(ACTION_STOP));
    }

    public static void conditionsChanged(Context c) {
        if (!running) return;
        c.startService(new Intent(c, SyncService.class).setAction(ACTION_CONDITIONS));
    }

    private static volatile boolean isWanted = false;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            shutdown();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        goForeground(text());
        if (ACTION_CONDITIONS.equals(action)) {
            applyConditions(true);
            return START_STICKY;
        }
        if (loop == null || !loop.isAlive()) {
            wanted = true;
            isWanted = true;
            if (netCb == null) watchNetwork();
            if (powerRx == null) watchPower();
            setMulticast(onWifi);
            loop = new Thread(this::runLoop, "estoa-syncthing");
            loop.start();
        }
        return START_STICKY;
    }

    private void runLoop() {
        int crashes = 0;
        while (wanted) {
            long started = System.currentTimeMillis();
            int code = runOnce();
            if (!wanted) break;
            if (code == 3) {
                crashes = 0; // reinício pedido pelo próprio Syncthing (mudança de configuração)
                continue;
            }
            if (System.currentTimeMillis() - started > 60_000) crashes = 0;
            crashes++;
            Log.w(TAG, "Syncthing saiu com código " + code + " (" + crashes + ")");
            if (crashes > 5) {
                goForeground("Parado: o motor caiu várias vezes. Abra Arquivos > Registro.");
                wanted = false;
                isWanted = false;
                break;
            }
            sleep(Math.min(30_000, 2_000L * crashes));
        }
        running = false;
    }

    private int runOnce() {
        File bin = SyncEngine.binary(this);
        File home = SyncEngine.home(this);
        File log = SyncEngine.logFile(this);
        if (log.length() > 2_000_000) {
            //noinspection ResultOfMethodCallIgnored
            log.delete();
        }
        ProcessBuilder pb = new ProcessBuilder(
                bin.getAbsolutePath(), "serve",
                "--home=" + home.getAbsolutePath(),
                "--no-browser", "--no-restart", "--no-upgrade");
        Map<String, String> env = pb.environment();
        env.put("HOME", home.getAbsolutePath());
        env.put("TMPDIR", getCacheDir().getAbsolutePath());
        env.put("STGUIADDRESS", SyncEngine.GUI);
        env.put("STGUIAPIKEY", SyncEngine.apiKey(this));
        env.put("STNOUPGRADE", "1");
        env.put("STLOGFILE", "-");
        pb.redirectErrorStream(true);
        pb.redirectOutput(ProcessBuilder.Redirect.appendTo(log));
        try {
            proc = pb.start();
            running = true;
            lastAllowed = null;
            new Thread(() -> {
                // espera a API subir para aplicar "Só no Wi-Fi"
                for (int i = 0; i < 60 && wanted && proc != null; i++) {
                    if (SyncEngine.healthy(this)) {
                        SyncEngine.ensureGuiAuth(this);
                        applyConditions(true);
                        return;
                    }
                    sleep(1000);
                }
            }, "estoa-sync-ready").start();
            int code = proc.waitFor();
            running = false;
            return code;
        } catch (Exception e) {
            Log.e(TAG, "falha ao iniciar o Syncthing", e);
            running = false;
            return -1;
        }
    }

    private void shutdown() {
        wanted = false;
        isWanted = false;
        Process p = proc;
        if (p != null) {
            new Thread(() -> {
                SyncEngine.request(this, "POST", "/rest/system/shutdown", null, 3000);
                for (int i = 0; i < 20 && p.isAlive(); i++) sleep(250);
                if (p.isAlive()) p.destroy();
            }, "estoa-sync-stop").start();
        }
        if (netCb != null) {
            try {
                ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netCb);
            } catch (Exception ignored) {
            }
            netCb = null;
        }
        if (powerRx != null) {
            try {
                unregisterReceiver(powerRx);
            } catch (Exception ignored) {
            }
            powerRx = null;
        }
        setMulticast(false);
        pausedNoWifi = false;
        pausedNoCharge = false;
    }

    @Override
    public void onDestroy() {
        shutdown();
        super.onDestroy();
    }

    private void watchNetwork() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm == null) return;
        netCb = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onCapabilitiesChanged(Network n, NetworkCapabilities caps) {
                onWifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET);
                applyConditions(false);
            }

            @Override
            public void onLost(Network n) {
                onWifi = false;
                applyConditions(false);
            }
        };
        cm.registerDefaultNetworkCallback(netCb);
    }

    /**
     * Bateria: a trava de multicast faz o Wi-Fi do celular acordar para todo
     * pacote de grupo da rede. Antes ficava presa o tempo todo, até no 4G ou
     * pausado. Agora só no Wi-Fi e com a sincronização valendo.
     */
    private synchronized void setMulticast(boolean want) {
        if (want) {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm == null) return;
            if (mcast == null) {
                mcast = wm.createMulticastLock("estoa-sync");
                mcast.setReferenceCounted(false);
            }
            if (!mcast.isHeld()) mcast.acquire(); // descoberta local (outros aparelhos na mesma Wi-Fi)
        } else if (mcast != null && mcast.isHeld()) {
            mcast.release();
        }
    }

    /** Só carregando: acompanha tomada ligada e desligada. */
    private void watchPower() {
        Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        charging = b == null || b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
        powerRx = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                charging = Intent.ACTION_POWER_CONNECTED.equals(i.getAction());
                applyConditions(false);
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_POWER_CONNECTED);
        f.addAction(Intent.ACTION_POWER_DISCONNECTED);
        registerReceiver(powerRx, f);
    }

    /** Só no Wi-Fi e Só carregando: pausa ou retoma todos os aparelhos pela API. */
    private void applyConditions(boolean force) {
        boolean wifiOk = !SyncEngine.wifiOnly(this) || onWifi;
        boolean powerOk = !SyncEngine.chargingOnly(this) || charging;
        boolean allowed = wifiOk && powerOk;
        setMulticast(allowed && onWifi);
        pausedNoWifi = !wifiOk;
        pausedNoCharge = wifiOk && !powerOk;
        if (!force && lastAllowed != null && lastAllowed == allowed) {
            // a rede avisa mudanças a toda hora (sinal): só mexe no aviso se o texto mudou
            if (!text().equals(lastText)) goForeground(text());
            return;
        }
        lastAllowed = allowed;
        new Thread(() -> {
            if (!running) return;
            // Só mexe se a opção estiver ligada, ou para desfazer uma pausa nossa.
            boolean ours = SyncEngine.prefs(this).getBoolean("pausedByUs", false);
            if (!allowed) {
                SyncEngine.request(this, "POST", "/rest/system/pause", null, 5000);
                SyncEngine.prefs(this).edit().putBoolean("pausedByUs", true).apply();
            } else if (ours) {
                SyncEngine.request(this, "POST", "/rest/system/resume", null, 5000);
                SyncEngine.prefs(this).edit().putBoolean("pausedByUs", false).apply();
            }
        }, "estoa-sync-net").start();
        goForeground(text());
    }

    private String text() {
        if (pausedNoWifi) return "Pausado: sem Wi-Fi";
        if (pausedNoCharge) return "Pausado: fora da tomada";
        return "Sincronização ligada";
    }

    private volatile String lastText = null;

    private void goForeground(String text) {
        lastText = text;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Sincronização", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
        Notification n = new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.stat_notify_sync_noanim)
                .setContentTitle("Estoa · Arquivos")
                .setContentText(text)
                .setOngoing(true)
                .setContentIntent(pi)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }
}
