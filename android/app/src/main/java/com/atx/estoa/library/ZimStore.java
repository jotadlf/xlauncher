package com.atx.estoa.library;

import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import java.io.File;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.kiwix.libkiwix.Book;
import org.kiwix.libzim.Archive;
import org.kiwix.libzim.Item;

/**
 * Lista e abre os arquivos ZIM da Biblioteca.
 * Fontes: pastas e arquivos escolhidos pelo usuário (acesso por SAF, sem permissão de
 * "todos os arquivos") e a pasta do próprio app, onde ficam os downloads do catálogo.
 */
public final class ZimStore {

    private static final String TAG = "EstoaLibrary";
    private static final String PREFS = "estoa_library";
    private static final String KEY_SOURCES = "sources";
    private static ZimStore instance;

    public static synchronized ZimStore get(Context ctx) {
        if (instance == null) instance = new ZimStore(ctx.getApplicationContext());
        return instance;
    }

    static ZimStore peek() {
        return instance;
    }

    /** Um ZIM aberto. */
    public static final class Opened {
        public String key;
        public String id;
        public Archive archive;
        ParcelFileDescriptor pfd;
        public String source;
        public String sourceLabel;
        public String filePath;
        public String fileName;
        public String favicon;
        public Book book;
    }

    private static final class Found {
        String key, name, label, source, path;
        Uri uri;
        long size;
    }

    private final Context ctx;
    private final SharedPreferences prefs;
    private final Map<String, Opened> byKey = new HashMap<>();
    private final Map<String, Opened> byId = new LinkedHashMap<>();

    private ZimStore(Context ctx) {
        this.ctx = ctx;
        this.prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ---- fontes ----

    public synchronized List<String> sources() {
        List<String> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(prefs.getString(KEY_SOURCES, "[]"));
            for (int i = 0; i < a.length(); i++) out.add(a.getString(i));
        } catch (Exception ignored) { }
        return out;
    }

    public synchronized void addSource(String s) {
        List<String> l = sources();
        if (!l.contains(s)) l.add(s);
        prefs.edit().putString(KEY_SOURCES, new JSONArray(l).toString()).apply();
    }

    public synchronized void removeSource(String s) {
        List<String> l = sources();
        l.remove(s);
        prefs.edit().putString(KEY_SOURCES, new JSONArray(l).toString()).apply();
        try {
            Uri u = Uri.parse(s.substring(s.indexOf(':') + 1));
            ctx.getContentResolver().releasePersistableUriPermission(u, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) { }
    }

    /** Nome legível de uma fonte ("tree:uri" ou "file:uri"). */
    public String label(String s) {
        try {
            Uri u = Uri.parse(s.substring(s.indexOf(':') + 1));
            if (s.startsWith("tree:")) {
                String docId = DocumentsContract.getTreeDocumentId(u);
                String[] p = docId.split(":", 2);
                String vol = "primary".equals(p[0]) ? "Memória interna" : "Cartão SD";
                return p.length > 1 && !p[1].isEmpty() ? vol + " / " + p[1] : vol;
            }
            String n = displayName(u);
            return n != null ? n : u.getLastPathSegment();
        } catch (Exception e) {
            return s;
        }
    }

    private String displayName(Uri u) {
        try (Cursor c = ctx.getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) { }
        return null;
    }

    /** Pasta onde o catálogo salva: a do app com mais espaço livre (cartão SD, se houver). */
    public File downloadDir() {
        File best = null;
        long free = -1;
        for (File f : ctx.getExternalFilesDirs(null)) {
            if (f == null) continue;
            long fr = f.getUsableSpace();
            if (fr > free) { free = fr; best = f; }
        }
        if (best == null) best = ctx.getFilesDir();
        File z = new File(best, "zim");
        //noinspection ResultOfMethodCallIgnored
        z.mkdirs();
        return z;
    }

    private List<File> appDirs() {
        List<File> l = new ArrayList<>();
        for (File f : ctx.getExternalFilesDirs(null)) if (f != null) l.add(new File(f, "zim"));
        return l;
    }

    // ---- varredura ----

    private void walkTree(ContentResolver cr, Uri tree, String docId, int depth, String label, List<Found> out) {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        String[] cols = {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        };
        try (Cursor c = cr.query(children, cols, null, null, null)) {
            if (c == null) return;
            while (c.moveToNext()) {
                String id = c.getString(0);
                String name = c.getString(1);
                String mime = c.getString(2);
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    if (depth < 4 && name != null && !name.startsWith(".")) walkTree(cr, tree, id, depth + 1, label, out);
                } else if (name != null && name.toLowerCase().endsWith(".zim")) {
                    Found f = new Found();
                    f.uri = DocumentsContract.buildDocumentUriUsingTree(tree, id);
                    f.name = name;
                    f.size = c.isNull(3) ? 0 : c.getLong(3);
                    f.key = f.uri + "|" + f.size + "|" + (c.isNull(4) ? 0 : c.getLong(4));
                    f.label = label;
                    f.source = "folder";
                    out.add(f);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "pasta ilegível: " + tree, e);
        }
    }

    private List<Found> findAll() {
        List<Found> out = new ArrayList<>();
        for (File d : appDirs()) {
            File[] fs = d.listFiles();
            if (fs == null) continue;
            for (File f : fs) {
                String n = f.getName();
                if (!n.toLowerCase().endsWith(".zim")) continue;
                Found x = new Found();
                x.path = f.getAbsolutePath();
                x.name = n;
                x.size = f.length();
                x.key = x.path + "|" + x.size + "|" + f.lastModified();
                x.label = "Baixados pelo Estoa";
                x.source = "app";
                out.add(x);
            }
        }
        ContentResolver cr = ctx.getContentResolver();
        for (String s : sources()) {
            try {
                Uri u = Uri.parse(s.substring(s.indexOf(':') + 1));
                if (s.startsWith("tree:")) {
                    walkTree(cr, u, DocumentsContract.getTreeDocumentId(u), 0, label(s), out);
                } else if (s.startsWith("file:")) {
                    Found x = new Found();
                    x.uri = u;
                    x.name = displayName(u);
                    x.key = u.toString();
                    x.label = "Arquivo escolhido";
                    x.source = "file";
                    out.add(x);
                }
            } catch (Exception e) {
                Log.w(TAG, "fonte inválida: " + s, e);
            }
        }
        return out;
    }

    /** Relê as fontes, abre os ZIM novos e fecha os que sumiram. */
    public synchronized List<Opened> scan() {
        Map<String, Opened> keep = new HashMap<>();
        Map<String, Opened> ids = new LinkedHashMap<>();
        for (Found f : findAll()) {
            Opened o = byKey.get(f.key);
            if (o == null) o = open(f);
            if (o == null || ids.containsKey(o.id)) continue;
            keep.put(f.key, o);
            ids.put(o.id, o);
        }
        for (Map.Entry<String, Opened> e : byKey.entrySet()) {
            if (!keep.containsKey(e.getKey())) close(e.getValue());
        }
        byKey.clear();
        byKey.putAll(keep);
        byId.clear();
        byId.putAll(ids);
        return new ArrayList<>(byId.values());
    }

    public synchronized Opened byId(String id) {
        return byId.get(id);
    }

    public synchronized List<Opened> all() {
        if (byId.isEmpty()) return scan();
        return new ArrayList<>(byId.values());
    }

    private Opened open(Found f) {
        Opened o = new Opened();
        try {
            if (f.path != null) {
                o.archive = new Archive(f.path);
                o.filePath = f.path;
            } else {
                o.pfd = ctx.getContentResolver().openFileDescriptor(f.uri, "r");
                if (o.pfd == null) return null;
                o.archive = new Archive(o.pfd.getFileDescriptor());
            }
            o.key = f.key;
            o.id = o.archive.getUuid();
            o.source = f.source;
            o.sourceLabel = f.label;
            o.fileName = f.name;
            o.book = new Book();
            o.book.update(o.archive);
            o.favicon = favicon(o.archive);
            return o;
        } catch (Throwable e) {
            Log.w(TAG, "não abriu " + f.name, e);
            close(o);
            return null;
        }
    }

    private static String favicon(Archive a) {
        try {
            if (!a.hasIllustration(48)) return null;
            Item it = a.getIllustrationItem(48);
            byte[] data = it.getData().getData();
            String mime = it.getMimetype();
            if (mime == null || mime.isEmpty()) mime = "image/png";
            return "data:" + mime + ";base64," + Base64.encodeToString(data, Base64.NO_WRAP);
        } catch (Throwable e) {
            return null;
        }
    }

    private static void close(Opened o) {
        if (o == null) return;
        try { if (o.archive != null) o.archive.dispose(); } catch (Throwable ignored) { }
        try { if (o.pfd != null) o.pfd.close(); } catch (Throwable ignored) { }
    }

    /** Apaga um ZIM baixado pelo Estoa (só os da pasta do app). */
    public synchronized boolean delete(String id) {
        Opened o = byId.get(id);
        if (o == null || o.filePath == null || !"app".equals(o.source)) return false;
        close(o);
        byId.remove(id);
        byKey.remove(o.key);
        return new File(o.filePath).delete();
    }
}
