package com.atx.estoa.maps;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Environment;
import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * Onde guardar mapas e rotas: na memória do celular ou no cartão microSD
 * (pasta do Estoa no cartão: Android/data/com.atx.estoa/files, apagada se o
 * app for desinstalado). Novos downloads vão para o lugar escolhido; o que já
 * está no outro lugar continua valendo (a leitura procura nos dois).
 */
public final class Storage {
    private static final String PREFS = "estoa_storage";

    private Storage() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static boolean mounted(File f) {
        try {
            return f != null && Environment.MEDIA_MOUNTED.equals(Environment.getExternalStorageState(f));
        } catch (Exception e) {
            return false;
        }
    }

    /** Pasta do app no celular (ou na memória interna, se não houver). */
    public static File phone(Context c) {
        File b = c.getExternalFilesDir(null);
        return b != null ? b : c.getFilesDir();
    }

    /** Pasta do app no cartão microSD, ou null sem cartão. */
    public static File card(Context c) {
        File[] ds = c.getExternalFilesDirs(null);
        if (ds == null) return null;
        for (int i = 1; i < ds.length; i++) {
            File d = ds[i];
            if (d == null || !mounted(d)) continue;
            try {
                if (Environment.isExternalStorageRemovable(d)) return d;
            } catch (Exception ignored) {}
        }
        return null;
    }

    public static boolean wantsCard(Context c) {
        return prefs(c).getBoolean("card", false);
    }

    public static void setCard(Context c, boolean card) {
        prefs(c).edit().putBoolean("card", card).apply();
    }

    /** Onde os novos arquivos vão (cria a subpasta). */
    public static File target(Context c, String sub) {
        File root = wantsCard(c) ? card(c) : null;
        if (root == null) root = phone(c);
        File d = new File(root, sub);
        if (!d.exists()) d.mkdirs();
        return d;
    }

    /** Todas as subpastas que existem (celular primeiro). */
    public static List<File> all(Context c, String sub) {
        List<File> out = new ArrayList<>();
        File p = new File(phone(c), sub);
        if (!p.exists()) p.mkdirs();
        out.add(p);
        File k = card(c);
        if (k != null) {
            File d = new File(k, sub);
            if (d.isDirectory()) out.add(d);
        }
        return out;
    }

    /** O arquivo onde estiver; sem achar, o caminho no lugar escolhido. */
    public static File find(Context c, String sub, String name) {
        for (File d : all(c, sub)) {
            File f = new File(d, name);
            if (f.isFile() && f.length() > 0) return f;
        }
        return new File(target(c, sub), name);
    }

    public static com.getcapacitor.JSObject info(Context c) {
        com.getcapacitor.JSObject r = new com.getcapacitor.JSObject();
        File k = card(c);
        r.put("hasCard", k != null);
        r.put("card", k != null && wantsCard(c));
        r.put("phoneFree", phone(c).getUsableSpace());
        if (k != null) r.put("cardFree", k.getUsableSpace());
        return r;
    }
}
