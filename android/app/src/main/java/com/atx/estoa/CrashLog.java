package com.atx.estoa;

import android.content.Context;
import android.util.Log;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.Date;
import java.util.Locale;

/**
 * Registro de erros do Estoa, para a pessoa copiar e mandar.
 * Guarda: o último fechamento por erro (arquivo), as últimas linhas do
 * próprio Estoa (memória) e o logcat do próprio app (o Android só mostra
 * as linhas do próprio app). Nada sai do aparelho sozinho.
 */
public final class CrashLog {

    private static final String FILE = "estoa-crash.txt";
    private static final ArrayDeque<String> lines = new ArrayDeque<>();
    private static File dir;

    private CrashLog() {}

    static void install(Context ctx) {
        dir = ctx.getFilesDir();
        Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try {
                saveCrash("Fechou por erro na thread " + t.getName() + "\n" + stack(e));
            } catch (Throwable ignored) {
            }
            if (prev != null) prev.uncaughtException(t, e);
        });
    }

    private static String now() {
        return new SimpleDateFormat("dd/MM HH:mm:ss", Locale.ROOT).format(new Date());
    }

    public static String stack(Throwable e) {
        StringWriter w = new StringWriter();
        e.printStackTrace(new PrintWriter(w));
        return w.toString();
    }

    /**
     * Só na memória: o logcat do Android fica no aparelho e pode ser lido por
     * cabo (adb) ou perícia. Erros que fecham o app vão para o logcat.
     */
    public static synchronized void log(String s) {
        lines.addLast(now() + " " + s);
        while (lines.size() > 300) lines.removeFirst();
    }

    public static void saveCrash(String s) {
        log("ERRO: " + s);
        Log.e("Estoa", s);
        if (dir == null) return;
        try (FileOutputStream out = new FileOutputStream(new File(dir, FILE))) {
            out.write((now() + "\n" + s).getBytes(StandardCharsets.UTF_8));
        } catch (Throwable ignored) {
        }
    }

    public static String lastCrash() {
        try {
            File f = new File(dir, FILE);
            if (!f.exists()) return null;
            return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
        } catch (Throwable e) {
            return null;
        }
    }

    /** Pânico: some o registro da memória e o arquivo do último erro. */
    public static synchronized void clearAll() {
        lines.clear();
        clearCrash();
    }

    public static void clearCrash() {
        if (dir != null) new File(dir, FILE).delete();
    }

    public static synchronized String recent() {
        return String.join("\n", lines);
    }

    /** As últimas linhas do logcat deste app (inclui o processo anterior, se ainda estiver no buffer). */
    public static String logcat() {
        StringBuilder sb = new StringBuilder();
        try {
            Process p = new ProcessBuilder("logcat", "-d", "-t", "500", "-v", "time").redirectErrorStream(true).start();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
                String l;
                while ((l = r.readLine()) != null) sb.append(l).append('\n');
            }
        } catch (Throwable e) {
            sb.append("logcat indisponível: ").append(e);
        }
        return sb.toString();
    }
}
