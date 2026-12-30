package com.atx.estoa.energy;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.os.BatteryManager;
import android.os.Build;
import android.view.Display;
import android.view.WindowManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * Bateria e calor: medição feita no próprio celular (sem PC) e a opção de
 * tela a 60 Hz. Nada sai do aparelho.
 */
public final class Energy {

    private Energy() {}

    public static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("estoa.energia", Context.MODE_PRIVATE);
    }

    public static boolean tela60(Context c) {
        return prefs(c).getBoolean("tela60", false);
    }

    /**
     * Pede ao Android a tela a 60 Hz só enquanto o Estoa está na frente.
     * Em celular de 120 Hz isso corta pela metade os quadros que a tela
     * desenha quando algo se mexe. Os outros apps não mudam.
     */
    public static void applyFrameRate(Activity a) {
        boolean on = tela60(a);
        WindowManager.LayoutParams lp = a.getWindow().getAttributes();
        int modeId = 0;
        float rate = 0f;
        if (on) {
            Display d = Build.VERSION.SDK_INT >= 30 ? a.getDisplay() : a.getWindowManager().getDefaultDisplay();
            if (d != null) {
                Display.Mode cur = d.getMode();
                Display.Mode best = null;
                for (Display.Mode m : d.getSupportedModes()) {
                    if (m.getPhysicalWidth() != cur.getPhysicalWidth() || m.getPhysicalHeight() != cur.getPhysicalHeight()) continue;
                    if (best == null || Math.abs(m.getRefreshRate() - 60f) < Math.abs(best.getRefreshRate() - 60f)) best = m;
                }
                if (best != null && best.getRefreshRate() < cur.getRefreshRate() + 0.5f) modeId = best.getModeId();
            }
            rate = 60f;
        }
        if (lp.preferredDisplayModeId == modeId && lp.preferredRefreshRate == rate) return;
        lp.preferredDisplayModeId = modeId;
        lp.preferredRefreshRate = rate;
        a.getWindow().setAttributes(lp);
    }

    /**
     * Fotografia do momento: temperatura da bateria e o tempo de CPU somado
     * de cada processo do Estoa (o app, o Syncthing e o Tor). A tela compara
     * duas fotografias para saber quem está gastando.
     */
    public static JSObject snapshot(Activity a) {
        JSObject o = new JSObject();
        Intent b = a.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (b != null) {
            int t = b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE);
            if (t != Integer.MIN_VALUE) o.put("tempC", t / 10.0);
            o.put("charging", b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0);
            int lvl = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), sc = b.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
            if (lvl >= 0 && sc > 0) o.put("level", Math.round(lvl * 100f / sc));
        }
        o.put("at", android.os.SystemClock.elapsedRealtime());
        Display d = Build.VERSION.SDK_INT >= 30 ? a.getDisplay() : a.getWindowManager().getDefaultDisplay();
        if (d != null) o.put("hz", Math.round(d.getRefreshRate()));
        o.put("tela60", tela60(a));
        JSArray procs = new JSArray();
        int me = android.os.Process.myUid();
        File[] all = new File("/proc").listFiles();
        if (all != null) {
            for (File p : all) {
                String n = p.getName();
                if (n.isEmpty() || !Character.isDigit(n.charAt(0))) continue;
                try {
                    String status = new String(Files.readAllBytes(new File(p, "status").toPath()), StandardCharsets.UTF_8);
                    int i = status.indexOf("\nUid:");
                    if (i < 0) continue;
                    String[] u = status.substring(i + 5).trim().split("\\s+");
                    if (Integer.parseInt(u[0]) != me) continue;
                    String stat = new String(Files.readAllBytes(new File(p, "stat").toPath()), StandardCharsets.UTF_8);
                    int l = stat.indexOf('('), r = stat.lastIndexOf(')');
                    String name = stat.substring(l + 1, r);
                    String[] f = stat.substring(r + 2).split(" ");
                    long ticks = Long.parseLong(f[11]) + Long.parseLong(f[12]);
                    JSObject x = new JSObject();
                    x.put("pid", Integer.parseInt(n));
                    x.put("name", name);
                    x.put("ms", ticks * 10); // 100 tiques por segundo no Android
                    procs.put(x);
                } catch (Exception ignored) {
                    // processo acabou no meio da leitura
                }
            }
        }
        o.put("procs", procs);
        return o;
    }
}
