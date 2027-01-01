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
import java.io.File;
import android.provider.MediaStore;
import androidx.core.content.FileProvider;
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
        // Foto de câmera que ficou de uma vez em que o app fechou no meio
        MessagesEngine.deleteTree(new File(getContext().getCacheDir(), "estoa-fotos"));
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
        String bad = EstoaRules.passwordProblem(pw);
        if (name.isEmpty() || bad != null) {
            call.reject(name.isEmpty() ? "Escreva um nome" : bad);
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

    /** Botão de pânico: destrói a chave e apaga o perfil (all = todos os dados do Estoa). */
    @PluginMethod
    public void panic(PluginCall call) {
        if (!"APAGAR".equals(call.getString("confirm", ""))) {
            call.reject("Confirmação errada");
            return;
        }
        boolean all = call.getBoolean("all", false);
        call.resolve();
        new Thread(() -> {
            if (engine != null) engine.panic(all);
            else {
                EstoaKeyStrengthener.destroy();
                MessagesEngine.openUninstall(getContext());
                if (all) {
                    android.app.ActivityManager am = getContext().getSystemService(android.app.ActivityManager.class);
                    if (am != null && am.clearApplicationUserData()) return;
                }
                android.os.Process.killProcess(android.os.Process.myPid());
            }
        }, "estoa-panico").start();
    }

    /** Chat Seguro aberto: sem print sempre. Fechado: volta à opção do Estoa (Privacy). */
    @PluginMethod
    public void setSecure(PluginCall call) {
        com.atx.estoa.Privacy.chatOpen = call.getBoolean("on", true);
        getActivity().runOnUiThread(() -> com.atx.estoa.Privacy.apply(getActivity()));
        call.resolve();
    }

    /** Locais marcados no Mapa: avisa quando um contato que compartilha a localização entra ou sai. */
    @PluginMethod
    public void setPlaces(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        try {
            com.getcapacitor.JSArray a = call.getArray("places");
            engine.setPlaces(a == null ? "[]" : a.toString());
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /** Conversa trancada: some da lista, não avisa e só abre com a senha. key = "c:<contato>" ou "g:<grupo>". */
    @PluginMethod
    public void lockChat(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        String key = call.getString("key");
        if (key == null) { call.reject("Faltou a conversa"); return; }
        try {
            engine.setChatLocked(key, call.getBoolean("on", true));
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /** Código secreto das trancadas: { has } / { code, old } cria ou troca. */
    @PluginMethod
    public void lockCode(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        String code = call.getString("code");
        new Thread(() -> {
            try {
                if (code != null) engine.setLockCode(code, call.getString("old"));
                JSObject o = new JSObject();
                o.put("has", engine.hasLockCode());
                call.resolve(o);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        }).start();
    }

    /** Busca: com o código certo as trancadas aparecem ({ ok }); errado, nada muda. */
    @PluginMethod
    public void revealLocked(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        String code = call.getString("code");
        new Thread(() -> {
            JSObject o = new JSObject();
            o.put("ok", engine.revealLocked(code));
            call.resolve(o);
        }).start();
    }

    @PluginMethod
    public void hideLocked(PluginCall call) {
        if (engine != null) engine.hideLocked();
        call.resolve();
    }

    @PluginMethod
    public void sendPlace(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        JSObject pl = call.getObject("place");
        Integer id = call.getInt("contactId");
        if (pl == null || id == null) { call.reject("Faltou o local ou o contato"); return; }
        new Thread(() -> {
            try {
                engine.sendPlace(id, pl.toString());
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void sharedPlaces(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        JSObject o = new JSObject();
        try {
            o.put("places", new com.getcapacitor.JSArray(engine.sharedPlaces().toString()));
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        call.resolve(o);
    }

    @PluginMethod
    public void answerPlace(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        String key = call.getString("key");
        if (key == null) { call.reject("Faltou o local"); return; }
        engine.answerPlace(key, call.getBoolean("accept", false), call.getBoolean("forget", false));
        call.resolve();
    }

    /** Pedir a senha de novo ao voltar ao Estoa depois de 1 min fora (opcional, desligado). */
    @PluginMethod
    public void lockOptions(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        if (call.getData().has("relockOnLeave")) engine.setRelockOnLeave(call.getBoolean("relockOnLeave", false));
        JSObject o = new JSObject();
        o.put("relockOnLeave", engine.relockOnLeave());
        call.resolve(o);
    }

    /** Copia marcando como sensível (o teclado não guarda no histórico) e limpa depois de 60 s. */
    @PluginMethod
    public void copy(PluginCall call) {
        String text = call.getString("text", "");
        getActivity().runOnUiThread(() -> {
            android.content.ClipboardManager cm = (android.content.ClipboardManager)
                    getContext().getSystemService(android.content.Context.CLIPBOARD_SERVICE);
            if (cm == null) { call.reject("Sem área de transferência"); return; }
            android.content.ClipData clip = android.content.ClipData.newPlainText("Estoa", text);
            android.os.PersistableBundle extras = new android.os.PersistableBundle();
            extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
            clip.getDescription().setExtras(extras);
            cm.setPrimaryClip(clip);
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                try {
                    android.content.ClipData now = cm.getPrimaryClip();
                    if (now != null && now.getItemCount() > 0 && text.contentEquals(now.getItemAt(0).coerceToText(getContext()))) {
                        if (Build.VERSION.SDK_INT >= 28) cm.clearPrimaryClip();
                        else cm.setPrimaryClip(android.content.ClipData.newPlainText("", ""));
                    }
                } catch (Throwable ignored) {
                }
            }, 60_000);
            call.resolve();
        });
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

    /** Convite único: um QR que basta um celular ler. */
    @PluginMethod
    public void invite(PluginCall call) {
        run(call, () -> engine.invite());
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
    public void clearChat(PluginCall call) {
        int id = call.getInt("id", -1);
        run(call, () -> engine.clearChat(id));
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

    /** Bateria: quando o Tor fica ligado (dados móveis, só na tomada). */
    @PluginMethod
    public void torPower(PluginCall call) {
        run(call, () -> engine.torPower());
    }

    @PluginMethod
    public void setTorPower(PluginCall call) {
        Boolean mobile = call.getBoolean("mobile");
        Boolean onlyCharging = call.getBoolean("onlyCharging");
        run(call, () -> {
            engine.setTorPower(mobile, onlyCharging);
            return engine.torPower();
        });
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

    // ---------- Localização (validação, a cada 30 min) ----------

    @PluginMethod
    public void startSharing(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        if (!engine.locationPermission()) {
            getActivity().requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION}, 7707);
            call.reject("Permita a localização e toque de novo");
            return;
        }
        int id = call.getInt("id", -1);
        run(call, () -> { engine.startSharing(id); return null; });
    }

    @PluginMethod
    public void sendLocationNow(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        engine.sendLocationNow();
        call.resolve();
    }

    @PluginMethod
    public void stopSharing(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        int id = call.getInt("id", -1);
        run(call, () -> { engine.stopSharing(id); return null; });
    }

    // ---------- Imagens ----------

    /** Escolhe uma imagem da galeria e manda para o contato. */
    @PluginMethod
    public void sendImageFromGallery(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        Intent i = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(call, Intent.createChooser(i, "Escolher imagem"), "onImagePicked");
    }

    @ActivityCallback
    private void onImagePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != android.app.Activity.RESULT_OK || uri == null) {
            call.resolve(cancelled());
            return;
        }
        int id = call.getInt("id", -1);
        String text = call.getString("text", null);
        if (call.getBoolean("avatar", false)) {
            run(call, () -> engine.setAvatar(uri));
            return;
        }
        run(call, () -> { engine.sendImage(id, uri, text); return null; });
    }

    private File photoFile;

    /** Tira uma foto com a câmera e manda para o contato. */
    @PluginMethod
    public void sendImageFromCamera(PluginCall call) {
        if (engine == null) { call.reject("Mensagens indisponíveis"); return; }
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            getActivity().requestPermissions(new String[]{Manifest.permission.CAMERA}, 7706);
            call.reject("Permita a câmera e toque de novo");
            return;
        }
        try {
            File dir = new File(getContext().getCacheDir(), "estoa-fotos");
            dir.mkdirs();
            photoFile = new File(dir, "foto.jpg");
            Uri out = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", photoFile);
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, out)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, i, "onPhotoTaken");
        } catch (Exception e) {
            call.reject("Câmera indisponível: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void onPhotoTaken(PluginCall call, ActivityResult result) {
        if (call == null) return;
        File f = photoFile;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || f == null || f.length() == 0) {
            // Alguns apps de câmera gravam mesmo quando a pessoa cancela
            MessagesEngine.deleteTree(new File(getContext().getCacheDir(), "estoa-fotos"));
            call.resolve(cancelled());
            return;
        }
        int id = call.getInt("id", -1);
        String text = call.getString("text", null);
        boolean avatar = call.getBoolean("avatar", false);
        Uri uri = Uri.fromFile(f);
        run(call, () -> {
            try {
                if (avatar) return engine.setAvatar(uri);
                engine.sendImage(id, uri, text);
            } finally {
                // A foto original não fica no celular: só a versão no banco criptografado
                f.delete();
            }
            return null;
        });
    }

    // ---------- Grupos ----------

    private static java.util.List<Integer> ids(PluginCall call) {
        java.util.List<Integer> out = new java.util.ArrayList<>();
        com.getcapacitor.JSArray a = call.getArray("contacts");
        if (a == null) return out;
        for (int i = 0; i < a.length(); i++) {
            int v = a.optInt(i, -1);
            if (v >= 0) out.add(v);
        }
        return out;
    }

    @PluginMethod
    public void groups(PluginCall call) {
        run(call, () -> engine.groups());
    }

    @PluginMethod
    public void createGroup(PluginCall call) {
        String name = call.getString("name", "");
        java.util.List<Integer> list = ids(call);
        run(call, () -> engine.createGroup(name, list));
    }

    @PluginMethod
    public void inviteToGroup(PluginCall call) {
        String g = call.getString("group", "");
        java.util.List<Integer> list = ids(call);
        run(call, () -> { engine.invite(g, list); return null; });
    }

    @PluginMethod
    public void invitable(PluginCall call) {
        String g = call.getString("group", "");
        run(call, () -> engine.invitable(g));
    }

    @PluginMethod
    public void answerInvite(PluginCall call) {
        int id = call.getInt("contactId", -1);
        String g = call.getString("group", "");
        boolean accept = call.getBoolean("accept", false);
        run(call, () -> { engine.answerInvite(id, g, accept); return null; });
    }

    @PluginMethod
    public void groupMessages(PluginCall call) {
        String g = call.getString("group", "");
        run(call, () -> engine.groupMessages(g));
    }

    @PluginMethod
    public void sendGroup(PluginCall call) {
        String g = call.getString("group", "");
        String text = call.getString("text", "");
        run(call, () -> { engine.sendGroup(g, text); return null; });
    }

    @PluginMethod
    public void leaveGroup(PluginCall call) {
        String g = call.getString("group", "");
        run(call, () -> { engine.leaveGroup(g); return null; });
    }

    @PluginMethod
    public void deleteMessage(PluginCall call) {
        int id = call.getInt("id", -1);
        String m = call.getString("msg", "");
        boolean all = call.getBoolean("all", false);
        run(call, () -> { if (all) engine.deleteForAll(id, m); else engine.deleteForMe(id, m); return null; });
    }

    @PluginMethod
    public void editMessage(PluginCall call) {
        int id = call.getInt("id", -1);
        String m = call.getString("msg", "");
        String text = call.getString("text", "");
        run(call, () -> { engine.editMessage(id, m, text); return null; });
    }

    @PluginMethod
    public void groupLink(PluginCall call) {
        String g = call.getString("group", "");
        run(call, () -> engine.groupLink(g));
    }

    @PluginMethod
    public void resetGroupLink(PluginCall call) {
        String g = call.getString("group", "");
        run(call, () -> { engine.resetGroupLink(g); return null; });
    }

    @PluginMethod
    public void joinGroup(PluginCall call) {
        String code = call.getString("code", "");
        run(call, () -> engine.joinGroup(code));
    }

    @PluginMethod
    public void setOpenGroup(PluginCall call) {
        if (engine != null) engine.setOpenGroup(call.getString("group", null));
        call.resolve();
    }

    private static JSObject cancelled() {
        JSObject o = new JSObject();
        o.put("cancelled", true);
        return o;
    }

    @PluginMethod
    public void image(PluginCall call) {
        String g = call.getString("g", "");
        String id = call.getString("id", "");
        String type = call.getString("type", "image/jpeg");
        run(call, () -> engine.image(g, id, type));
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
