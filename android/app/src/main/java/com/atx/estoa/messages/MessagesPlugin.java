package com.atx.estoa.messages;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;

import com.getcapacitor.annotation.ActivityCallback;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.journeyapps.barcodescanner.ScanIntentResult;
import com.journeyapps.barcodescanner.ScanOptions;

import java.io.ByteArrayOutputStream;
import java.util.EnumMap;
import java.util.Map;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Módulo Mensagens (etapa 5): ponte JS ↔ núcleo do Briar. */
@CapacitorPlugin(name = "Messages")
public class MessagesPlugin extends Plugin {

    private MessagesEngine engine;

    @Override
    public void load() {
        if (((com.atx.estoa.EstoaApp) getContext().getApplicationContext()).getMessagesComponent() == null) return;
        engine = MessagesEngine.get(getContext());
        engine.setListener((what, data) -> {
            data.put("what", what);
            notifyListeners("changed", data);
        });
    }

    private <T> void run(PluginCall call, MessagesEngine.Result<T> r) {
        if (engine == null) {
            String e = ((com.atx.estoa.EstoaApp) getContext().getApplicationContext()).getMessagesError();
            call.reject("Mensagens indisponíveis: " + e);
            return;
        }
        engine.async(r, (v, err) -> {
            if (err != null) call.reject(err);
            else if (v instanceof JSObject) call.resolve((JSObject) v);
            else call.resolve();
        });
    }

    @PluginMethod
    public void status(PluginCall call) {
        run(call, () -> engine.status());
    }

    @PluginMethod
    public void createAccount(PluginCall call) {
        String name = call.getString("name", "").trim();
        String pw = call.getString("password", "");
        if (name.isEmpty() || pw.length() < 8) {
            call.reject("Nome e senha de 8 letras ou mais");
            return;
        }
        run(call, () -> { engine.createAccount(name, pw); return null; });
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        String pw = call.getString("password", "");
        run(call, () -> { engine.signIn(pw); return null; });
    }

    @PluginMethod
    public void shutdown(PluginCall call) {
        call.resolve();
        if (engine == null) return;
        engine.shutdown();
    }

    @PluginMethod
    public void profile(PluginCall call) {
        run(call, () -> engine.profile());
    }

    @PluginMethod
    public void contacts(PluginCall call) {
        run(call, () -> engine.contacts());
    }

    @PluginMethod
    public void addContact(PluginCall call) {
        String link = call.getString("link", "");
        String alias = call.getString("alias", "");
        if (link.trim().isEmpty() || alias.trim().isEmpty()) {
            call.reject("Cole o link e dê um nome");
            return;
        }
        run(call, () -> { engine.addContact(link, alias); return null; });
    }

    @PluginMethod
    public void removePending(PluginCall call) {
        String id = call.getString("id", "");
        run(call, () -> { engine.removePending(id); return null; });
    }

    @PluginMethod
    public void removeContact(PluginCall call) {
        int id = call.getInt("id", -1);
        run(call, () -> { engine.removeContact(id); return null; });
    }

    @PluginMethod
    public void renameContact(PluginCall call) {
        int id = call.getInt("id", -1);
        String alias = call.getString("alias", null);
        run(call, () -> { engine.renameContact(id, alias); return null; });
    }

    @PluginMethod
    public void messages(PluginCall call) {
        int id = call.getInt("id", -1);
        run(call, () -> engine.messages(id));
    }

    @PluginMethod
    public void setOpen(PluginCall call) {
        if (engine != null) engine.setOpenContact(call.getInt("id", -1));
        call.resolve();
    }

    @PluginMethod
    public void send(PluginCall call) {
        int id = call.getInt("id", -1);
        String text = call.getString("text", "").trim();
        if (text.isEmpty()) {
            call.reject("Mensagem vazia");
            return;
        }
        run(call, () -> { engine.send(id, text); return null; });
    }

    @PluginMethod
    public void mailbox(PluginCall call) {
        run(call, () -> engine.mailbox());
    }

    @PluginMethod
    public void pairMailbox(PluginCall call) {
        String text = call.getString("text", "");
        run(call, () -> { engine.pairMailbox(text); return null; });
    }

    @PluginMethod
    public void unpairMailbox(PluginCall call) {
        run(call, () -> { engine.unpairMailbox(); return null; });
    }

    /** Pede para mostrar notificações (Android 13+). */
    @PluginMethod
    public void askNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(getContext(),
                Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            getActivity().requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7705);
        }
        call.resolve();
    }

    @PluginMethod
    public void batteryInfo(PluginCall call) {
        PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
        JSObject o = new JSObject();
        o.put("ignoring", pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(o);
    }

    /** Abre o pedido do sistema para não economizar bateria no Estoa (o Tor fica de pé). */
    @PluginMethod
    public void askBattery(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Não deu para abrir");
        }
    }

    /** QR de um texto (o link de contato), como imagem PNG em data URL. */
    @PluginMethod
    public void qr(PluginCall call) {
        String text = call.getString("text", "");
        try {
            Map<EncodeHintType, Object> hints = new EnumMap<>(EncodeHintType.class);
            hints.put(EncodeHintType.MARGIN, 1);
            BitMatrix m = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 600, 600, hints);
            int w = m.getWidth(), h = m.getHeight();
            int[] px = new int[w * h];
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                    px[y * w + x] = m.get(x, y) ? Color.BLACK : Color.WHITE;
            Bitmap b = Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.PNG, 100, out);
            JSObject o = new JSObject();
            o.put("dataUrl", "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            call.resolve(o);
        } catch (Exception e) {
            call.reject("QR: " + e.getMessage());
        }
    }

    /** Abre a câmera para ler um QR (link de contato ou da caixa postal). */
    @PluginMethod
    public void scan(PluginCall call) {
        ScanOptions opts = new ScanOptions()
                .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                .setPrompt(call.getString("prompt", "Aponte para o QR"))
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

    /** Registro para a pessoa copiar: último erro, linhas do Estoa e logcat do app. */
    @PluginMethod
    public void debugLog(PluginCall call) {
        new Thread(() -> {
            JSObject o = new JSObject();
            o.put("crash", com.atx.estoa.CrashLog.lastCrash());
            o.put("recent", com.atx.estoa.CrashLog.recent());
            o.put("logcat", call.getBoolean("logcat", false) ? com.atx.estoa.CrashLog.logcat() : "");
            call.resolve(o);
        }, "estoa-log").start();
    }

    @PluginMethod
    public void clearCrash(PluginCall call) {
        com.atx.estoa.CrashLog.clearCrash();
        call.resolve();
    }

    /** Erros da tela (JavaScript) também vão para o registro nativo. */
    @PluginMethod
    public void jsLog(PluginCall call) {
        com.atx.estoa.CrashLog.log("Tela: " + call.getString("text", ""));
        call.resolve();
    }

    /** Plano B: abrir o app Briar, se instalado. */
    @PluginMethod
    public void openBriar(PluginCall call) {
        Intent i = getContext().getPackageManager().getLaunchIntentForPackage("org.briarproject.briar.android");
        if (i == null) {
            call.reject("Briar não instalado");
            return;
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }
}
