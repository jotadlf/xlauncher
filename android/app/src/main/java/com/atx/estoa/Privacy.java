package com.atx.estoa;

import android.app.Activity;
import android.content.Context;
import android.view.WindowManager;

/**
 * Print no Estoa (pedido dele em 30/12): opcional no Estoa inteiro, ligado por
 * padrão; o Chat Seguro bloqueia sempre, com a opção ligada ou não.
 */
public final class Privacy {
    private Privacy() { }

    /** Tela do Chat Seguro aberta: bloqueia print, gravação e a miniatura nos Recentes. */
    public static volatile boolean chatOpen = false;

    private static android.content.SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("estoa_tela", Context.MODE_PRIVATE);
    }

    public static boolean blockAll(Context c) {
        return prefs(c).getBoolean("block_print", true);
    }

    public static void setBlockAll(Context c, boolean v) {
        prefs(c).edit().putBoolean("block_print", v).apply();
    }

    /** Aplica na janela (chame na thread da tela). */
    public static void apply(Activity a) {
        if (a == null) return;
        if (chatOpen || blockAll(a)) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
}
