package com.atx.estoa.launcher;

import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import androidx.activity.result.ActivityResult;
import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Ponte nativa do launcher: lista apps instalados, abre apps e
 * leva às configurações de tela inicial. Usada pela aba FAVORITOS/JOGOS/APPS.
 */
@CapacitorPlugin(name = "Launcher")
public class LauncherPlugin extends Plugin {

    private static final int ICON_PX = 128;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    /** Cache de ícones: pacote|versão -> data URL PNG. */
    private final Map<String, String> icons = new ConcurrentHashMap<>();
    private BroadcastReceiver receiver;

    @Override
    public void load() {
        receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                JSObject ev = new JSObject();
                ev.put("action", i.getAction());
                Uri d = i.getData();
                ev.put("packageName", d != null ? d.getSchemeSpecificPart() : null);
                notifyListeners("appsChanged", ev);
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_PACKAGE_ADDED);
        f.addAction(Intent.ACTION_PACKAGE_REMOVED);
        f.addAction(Intent.ACTION_PACKAGE_CHANGED);
        f.addAction(Intent.ACTION_PACKAGE_REPLACED);
        f.addDataScheme("package");
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= 33) {
            ctx.registerReceiver(receiver, f, Context.RECEIVER_EXPORTED);
        } else {
            ctx.registerReceiver(receiver, f);
        }
    }

    @Override
    protected void handleOnDestroy() {
        try { getContext().unregisterReceiver(receiver); } catch (Exception ignored) { }
        io.shutdown();
    }

    @PluginMethod
    public void listApps(PluginCall call) {
        final boolean withIcons = call.getBoolean("icons", true);
        io.execute(() -> {
            try {
                PackageManager pm = getContext().getPackageManager();
                Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
                List<ResolveInfo> list = pm.queryIntentActivities(main, 0);
                String self = getContext().getPackageName();
                JSArray out = new JSArray();
                for (ResolveInfo ri : list) {
                    String pkg = ri.activityInfo.packageName;
                    if (pkg.equals(self)) continue;
                    ApplicationInfo ai = ri.activityInfo.applicationInfo;
                    JSObject o = new JSObject();
                    o.put("packageName", pkg);
                    o.put("activity", ri.activityInfo.name);
                    o.put("label", String.valueOf(ri.loadLabel(pm)));
                    o.put("isGame", isGame(ai));
                    o.put("system", (ai.flags & ApplicationInfo.FLAG_SYSTEM) != 0);
                    long updated = 0;
                    try {
                        PackageInfo pi = pm.getPackageInfo(pkg, 0);
                        updated = pi.lastUpdateTime;
                        o.put("installed", pi.firstInstallTime);
                    } catch (Exception ignored) { }
                    o.put("updated", updated);
                    if (withIcons) o.put("icon", icon(pm, ri, pkg + "|" + ri.activityInfo.name + "|" + updated));
                    out.put(o);
                }
                JSObject ret = new JSObject();
                ret.put("apps", out);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Falha ao listar apps: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void launch(PluginCall call) {
        String pkg = call.getString("packageName");
        String act = call.getString("activity");
        if (pkg == null) { call.reject("packageName é obrigatório"); return; }
        try {
            Intent i;
            if (act != null) {
                i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
                i.setComponent(new ComponentName(pkg, act));
            } else {
                i = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
            }
            if (i == null) { call.reject("App não encontrado"); return; }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Não abriu: " + e.getMessage());
        }
    }

    @PluginMethod
    public void appDetails(PluginCall call) {
        String pkg = call.getString("packageName");
        if (pkg == null) { call.reject("packageName é obrigatório"); return; }
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void openHomeSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_HOME_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(i);
        } catch (Exception e) {
            Intent s = new Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(s);
        }
        call.resolve();
    }

    /** Bateria e calor: temperatura e CPU de cada processo do Estoa agora. */
    @PluginMethod
    public void energy(PluginCall call) {
        call.resolve(com.atx.estoa.energy.Energy.snapshot(getActivity()));
    }

    /** Tela a 60 Hz enquanto o Estoa está na frente (esquenta menos em celular de 120 Hz). */
    @PluginMethod
    public void setTela60(PluginCall call) {
        boolean v = Boolean.TRUE.equals(call.getBoolean("value", false));
        com.atx.estoa.energy.Energy.prefs(getContext()).edit().putBoolean("tela60", v).apply();
        getActivity().runOnUiThread(() -> {
            com.atx.estoa.energy.Energy.applyFrameRate(getActivity());
            call.resolve();
        });
    }

    // ---------- Papel de parede da galeria (tela inicial e Chat Seguro) ----------
    // Guarda uma cópia reduzida em files/papel/<alvo>.jpg: não some se a foto for
    // apagada da galeria. A do Chat Seguro entra no Pânico.

    private static java.io.File wallFile(Context c, String target) {
        String t = "chat".equals(target) ? "chat" : "home";
        return new java.io.File(new java.io.File(c.getFilesDir(), "papel"), t + ".jpg");
    }

    @PluginMethod
    public void pickWallpaper(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(call, Intent.createChooser(i, "Escolher papel de parede"), "onWallPicked");
    }

    @ActivityCallback
    private void onWallPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != android.app.Activity.RESULT_OK || uri == null) {
            JSObject o = new JSObject();
            o.put("cancelled", true);
            call.resolve(o);
            return;
        }
        String target = call.getString("target", "home");
        io.execute(() -> {
            try {
                java.io.File f = wallFile(getContext(), target);
                saveWall(uri, f);
                java.io.File blur = new java.io.File(f.getParentFile(), f.getName().replace(".jpg", "-vidro.jpg"));
                saveBlur(f, blur);
                JSObject o = new JSObject();
                o.put("path", f.getAbsolutePath());
                o.put("blurPath", blur.getAbsolutePath());
                o.put("t", f.lastModified());
                call.resolve(o);
            } catch (Throwable e) {
                call.reject("Não deu para usar essa imagem");
            }
        });
    }

    /** Lê a imagem reduzida (lado maior até 1600 px), endireita pela EXIF e grava JPEG. */
    private void saveWall(Uri uri, java.io.File out) throws Exception {
        android.content.ContentResolver cr = getContext().getContentResolver();
        android.graphics.BitmapFactory.Options b = new android.graphics.BitmapFactory.Options();
        b.inJustDecodeBounds = true;
        try (java.io.InputStream in = cr.openInputStream(uri)) { android.graphics.BitmapFactory.decodeStream(in, null, b); }
        if (b.outWidth <= 0 || b.outHeight <= 0) throw new Exception("imagem");
        int sample = 1;
        while (Math.max(b.outWidth, b.outHeight) / (sample * 2) >= 1600) sample *= 2;
        android.graphics.BitmapFactory.Options o = new android.graphics.BitmapFactory.Options();
        o.inSampleSize = sample;
        Bitmap bm;
        try (java.io.InputStream in = cr.openInputStream(uri)) { bm = android.graphics.BitmapFactory.decodeStream(in, null, o); }
        if (bm == null) throw new Exception("imagem");
        int rot = 0;
        try (java.io.InputStream in = cr.openInputStream(uri)) {
            int or = new android.media.ExifInterface(in).getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, 1);
            rot = or == 6 ? 90 : or == 3 ? 180 : or == 8 ? 270 : 0;
        } catch (Throwable ignored) { }
        float k = Math.min(1f, 1600f / Math.max(bm.getWidth(), bm.getHeight()));
        android.graphics.Matrix m = new android.graphics.Matrix();
        if (k < 1f) m.postScale(k, k);
        if (rot != 0) m.postRotate(rot);
        Bitmap r = Bitmap.createBitmap(bm, 0, 0, bm.getWidth(), bm.getHeight(), m, true);
        out.getParentFile().mkdirs();
        java.io.File tmp = new java.io.File(out.getParentFile(), out.getName() + ".tmp");
        try (java.io.FileOutputStream fo = new java.io.FileOutputStream(tmp)) { r.compress(Bitmap.CompressFormat.JPEG, 85, fo); }
        if (!tmp.renameTo(out)) throw new Exception("gravar");
    }

    /**
     * Cópia desfocada para o vidro fosco, feita uma vez: reduz muito e amplia de
     * novo com filtro (fica liso como vidro fosco). Na tela é só uma imagem:
     * nenhum desfoque por quadro, nada a mais de bateria.
     */
    private static void saveBlur(java.io.File src, java.io.File out) throws Exception {
        Bitmap b = android.graphics.BitmapFactory.decodeFile(src.getAbsolutePath());
        if (b == null) throw new Exception("imagem");
        int w = Math.max(8, b.getWidth() / 24), h = Math.max(8, b.getHeight() / 24);
        Bitmap s = Bitmap.createScaledBitmap(b, w, h, true);
        Bitmap m = Bitmap.createScaledBitmap(s, w * 3, h * 3, true);
        Bitmap big = Bitmap.createScaledBitmap(m, Math.max(1, b.getWidth() / 3), Math.max(1, b.getHeight() / 3), true);
        try (java.io.FileOutputStream fo = new java.io.FileOutputStream(out)) { big.compress(Bitmap.CompressFormat.JPEG, 80, fo); }
    }

    @PluginMethod
    public void removeWallpaper(PluginCall call) {
        java.io.File f = wallFile(getContext(), call.getString("target", "home"));
        //noinspection ResultOfMethodCallIgnored
        f.delete();
        //noinspection ResultOfMethodCallIgnored
        new java.io.File(f.getParentFile(), f.getName().replace(".jpg", "-vidro.jpg")).delete();
        call.resolve();
    }

    @PluginMethod
    public void printOptions(PluginCall call) {
        if (call.getData().has("block")) {
            com.atx.estoa.Privacy.setBlockAll(getContext(), call.getBoolean("block", true));
            getActivity().runOnUiThread(() -> com.atx.estoa.Privacy.apply(getActivity()));
        }
        JSObject o = new JSObject();
        o.put("block", com.atx.estoa.Privacy.blockAll(getContext()));
        call.resolve(o);
    }

    /** Navegação no Mapa: tela acesa enquanto navega (só com o Estoa na frente). */
    @PluginMethod
    public void keepScreenOn(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    @PluginMethod
    public void isDefaultHome(PluginCall call) {
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        ResolveInfo ri = getContext().getPackageManager().resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY);
        boolean yes = ri != null && ri.activityInfo != null
                && getContext().getPackageName().equals(ri.activityInfo.packageName);
        JSObject ret = new JSObject();
        ret.put("value", yes);
        call.resolve(ret);
    }

    private static boolean isGame(ApplicationInfo ai) {
        if (Build.VERSION.SDK_INT >= 26 && ai.category == ApplicationInfo.CATEGORY_GAME) return true;
        //noinspection deprecation
        return (ai.flags & ApplicationInfo.FLAG_IS_GAME) != 0;
    }

    private String icon(PackageManager pm, ResolveInfo ri, String key) {
        String cached = icons.get(key);
        if (cached != null) return cached;
        try {
            Drawable d = ri.loadIcon(pm);
            Bitmap b = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(b);
            d.setBounds(0, 0, ICON_PX, ICON_PX);
            d.draw(c);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.PNG, 100, bos);
            b.recycle();
            String url = "data:image/png;base64," + Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
            icons.put(key, url);
            return url;
        } catch (Exception e) {
            return null;
        }
    }
}
