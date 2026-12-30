package com.atx.estoa.sync;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

/**
 * Peças comuns do motor de sincronização: onde fica o Syncthing,
 * a chave da API local e as chamadas HTTP para 127.0.0.1.
 *
 * O binário do Syncthing vai dentro do APK como libsyncthing.so
 * (compilado no CI) e roda como processo filho do serviço.
 */
public final class SyncEngine {

    /** Porta só local. 8385 para não brigar com o Syncthing-Fork (8384). */
    public static final String GUI = "http://127.0.0.1:8385";
    private static final String PREFS = "estoa.sync";

    private SyncEngine() {}

    public static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static File home(Context c) {
        File h = new File(c.getFilesDir(), "syncthing");
        //noinspection ResultOfMethodCallIgnored
        h.mkdirs();
        return h;
    }

    public static File binary(Context c) {
        return new File(c.getApplicationInfo().nativeLibraryDir, "libsyncthing.so");
    }

    public static File logFile(Context c) {
        return new File(home(c), "estoa-syncthing.log");
    }

    public static boolean enabled(Context c) {
        return prefs(c).getBoolean("enabled", false);
    }

    public static boolean wifiOnly(Context c) {
        return prefs(c).getBoolean("wifiOnly", false);
    }

    /** Só carregando: fora da tomada as conexões ficam pausadas (bateria). */
    public static boolean chargingOnly(Context c) {
        return prefs(c).getBoolean("chargingOnly", false);
    }

    /** Chave da API: criada uma vez, fica só no aparelho. */
    public static synchronized String apiKey(Context c) {
        SharedPreferences p = prefs(c);
        String k = p.getString("apiKey", null);
        if (k == null) {
            String abc = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
            SecureRandom r = new SecureRandom();
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < 40; i++) b.append(abc.charAt(r.nextInt(abc.length())));
            k = b.toString();
            p.edit().putString("apiKey", k).apply();
        }
        return k;
    }

    /** Resposta crua da API REST do Syncthing. status 0 = motor fora do ar. */
    public static final class Resp {
        public final int status;
        public final String body;

        Resp(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    public static Resp request(Context c, String method, String path, String body, int timeoutMs) {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(GUI + path).openConnection();
            con.setConnectTimeout(3000);
            con.setReadTimeout(timeoutMs);
            con.setRequestProperty("X-API-Key", apiKey(c));
            // Só GET, POST, PUT e DELETE: edições mandam o objeto inteiro com PUT.
            con.setRequestMethod(method);
            if (body != null) {
                con.setDoOutput(true);
                con.setRequestProperty("Content-Type", "application/json");
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = con.getOutputStream()) {
                    os.write(bytes);
                }
            }
            int code = con.getResponseCode();
            InputStream in = code >= 400 ? con.getErrorStream() : con.getInputStream();
            String text = "";
            if (in != null) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                in.close();
                text = bo.toString("UTF-8");
            }
            return new Resp(code, text);
        } catch (Exception e) {
            return new Resp(0, String.valueOf(e.getMessage()));
        } finally {
            if (con != null) con.disconnect();
        }
    }

    /**
     * O painel local do Syncthing (127.0.0.1) não tinha senha: qualquer outro app
     * do celular conseguia mandar nele. Põe usuário e senha aleatória (ninguém
     * precisa dela); o Estoa continua entrando pela chave da API.
     */
    public static void ensureGuiAuth(Context c) {
        Resp r = request(c, "GET", "/rest/config/gui", null, 5000);
        if (r.status != 200) return;
        try {
            org.json.JSONObject g = new org.json.JSONObject(r.body);
            if (!g.optString("user", "").isEmpty() && !g.optString("password", "").isEmpty()) return;
            byte[] b = new byte[24];
            new SecureRandom().nextBytes(b);
            g.put("user", "estoa");
            g.put("password", android.util.Base64.encodeToString(b, android.util.Base64.NO_WRAP));
            Resp w = request(c, "PUT", "/rest/config/gui", g.toString(), 5000);
            android.util.Log.i("EstoaSync", "senha do painel local: " + w.status);
        } catch (Exception e) {
            android.util.Log.w("EstoaSync", "senha do painel local falhou", e);
        }
    }

    public static boolean healthy(Context c) {
        return request(c, "GET", "/rest/noauth/health", null, 2000).status == 200;
    }
}
