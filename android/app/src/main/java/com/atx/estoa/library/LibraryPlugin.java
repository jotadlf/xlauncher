package com.atx.estoa.library;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;
import org.kiwix.libkiwix.Book;
import org.kiwix.libkiwix.JNIKiwix;
import org.kiwix.libzim.Archive;
import org.kiwix.libzim.Entry;
import org.kiwix.libzim.Query;
import org.kiwix.libzim.Search;
import org.kiwix.libzim.SearchIterator;
import org.kiwix.libzim.Searcher;
import org.kiwix.libzim.SuggestionItem;
import org.kiwix.libzim.SuggestionIterator;
import org.kiwix.libzim.SuggestionSearcher;

/** Biblioteca offline (etapa 3): arquivos ZIM com libkiwix. */
@CapacitorPlugin(name = "Library")
public class LibraryPlugin extends Plugin {

    private final ExecutorService io = Executors.newFixedThreadPool(2);
    private ZimStore store;
    private String loadError;
    private SharedPreferences dl;

    @Override
    public void load() {
        try {
            new JNIKiwix(getContext());
        } catch (Throwable e) {
            loadError = String.valueOf(e.getMessage());
        }
        store = ZimStore.get(getContext());
        dl = getContext().getSharedPreferences("estoa_library_downloads", Context.MODE_PRIVATE);
        getBridge().setWebViewClient(new ZimWebViewClient(getBridge()));
    }

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        if (ZimWebViewClient.HOST.equals(url.getHost())) return false;
        return null;
    }

    @Override
    protected void handleOnDestroy() {
        io.shutdown();
    }

    private boolean ready(PluginCall call) {
        if (loadError != null) {
            call.reject("libkiwix não carregou: " + loadError);
            return false;
        }
        return true;
    }

    // ---- livros ----

    @PluginMethod
    public void list(PluginCall call) {
        if (!ready(call)) return;
        io.execute(() -> {
            try {
                checkDownloads();
                JSArray books = new JSArray();
                for (ZimStore.Opened o : store.scan()) books.put(info(o));
                JSObject r = new JSObject();
                r.put("books", books);
                r.put("origin", ZimWebViewClient.ORIGIN);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    private static String s(String v) {
        return v == null ? "" : v;
    }

    private JSObject info(ZimStore.Opened o) {
        Book b = o.book;
        Archive a = o.archive;
        JSObject j = new JSObject();
        j.put("id", o.id);
        j.put("title", s(b.getTitle()).isEmpty() ? s(o.fileName) : b.getTitle());
        j.put("description", s(b.getDescription()));
        j.put("language", s(b.getLanguage()));
        j.put("name", s(b.getName()));
        j.put("flavour", s(b.getFlavour()));
        j.put("category", s(b.getCategory()));
        j.put("tags", s(b.getTags()));
        j.put("creator", s(b.getCreator()));
        j.put("publisher", s(b.getPublisher()));
        j.put("date", s(b.getDate()));
        j.put("fileName", s(o.fileName));
        try { j.put("articles", a.getArticleCount()); } catch (Throwable e) { j.put("articles", 0); }
        try { j.put("media", a.getMediaCount()); } catch (Throwable e) { j.put("media", 0); }
        try { j.put("size", a.getFilesize()); } catch (Throwable e) { j.put("size", 0); }
        try { j.put("fulltext", a.hasFulltextIndex()); } catch (Throwable e) { j.put("fulltext", false); }
        j.put("favicon", o.favicon);
        j.put("source", o.source);
        j.put("sourceLabel", o.sourceLabel);
        j.put("deletable", "app".equals(o.source));
        return j;
    }

    @PluginMethod
    public void deleteBook(PluginCall call) {
        String id = call.getString("id", "");
        io.execute(() -> {
            JSObject r = new JSObject();
            r.put("deleted", store.delete(id));
            call.resolve(r);
        });
    }

    // ---- fontes ----

    @PluginMethod
    public void sources(PluginCall call) {
        JSArray arr = new JSArray();
        for (String s : store.sources()) {
            JSObject j = new JSObject();
            j.put("key", s);
            j.put("type", s.startsWith("tree:") ? "folder" : "file");
            j.put("label", store.label(s));
            arr.put(j);
        }
        File d = store.downloadDir();
        JSObject r = new JSObject();
        r.put("sources", arr);
        r.put("appDir", d.getAbsolutePath());
        r.put("free", d.getUsableSpace());
        call.resolve(r);
    }

    @PluginMethod
    public void addFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "pickedFolder");
    }

    @ActivityCallback
    private void pickedFolder(PluginCall call, ActivityResult result) {
        picked(call, result, "tree:");
    }

    @PluginMethod
    public void addFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "pickedFile");
    }

    @ActivityCallback
    private void pickedFile(PluginCall call, ActivityResult result) {
        picked(call, result, "file:");
    }

    private void picked(PluginCall call, ActivityResult result, String prefix) {
        if (call == null) return;
        Intent data = result.getData();
        JSObject r = new JSObject();
        if (data == null || data.getData() == null) {
            r.put("added", false);
            call.resolve(r);
            return;
        }
        Uri u = data.getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) { }
        store.addSource(prefix + u);
        r.put("added", true);
        call.resolve(r);
    }

    @PluginMethod
    public void removeSource(PluginCall call) {
        store.removeSource(call.getString("key", ""));
        call.resolve();
    }

    // ---- busca ----

    @PluginMethod
    public void suggest(PluginCall call) {
        if (!ready(call)) return;
        String id = call.getString("id", "");
        String text = call.getString("text", "");
        int limit = call.getInt("limit", 10);
        io.execute(() -> {
            try {
                ZimStore.Opened o = store.byId(id);
                JSArray arr = new JSArray();
                if (o != null && !text.trim().isEmpty()) {
                    synchronized (o) {
                        SuggestionSearcher ss = new SuggestionSearcher(o.archive);
                        SuggestionIterator it = ss.suggest(text).getResults(0, limit);
                        while (it.hasNext()) {
                            SuggestionItem x = it.next();
                            JSObject j = new JSObject();
                            j.put("title", x.getTitle());
                            j.put("path", x.getPath());
                            arr.put(j);
                        }
                        ss.dispose();
                    }
                }
                JSObject r = new JSObject();
                r.put("results", arr);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void search(PluginCall call) {
        if (!ready(call)) return;
        String id = call.getString("id", "");
        String text = call.getString("text", "");
        int start = call.getInt("start", 0);
        int count = call.getInt("count", 30);
        io.execute(() -> {
            try {
                ZimStore.Opened o = store.byId(id);
                JSArray arr = new JSArray();
                long total = 0;
                if (o != null && !text.trim().isEmpty()) {
                    synchronized (o) {
                        if (o.archive.hasFulltextIndex()) {
                            Searcher se = new Searcher(o.archive);
                            Search sr = se.search(new Query(text));
                            total = sr.getEstimatedMatches();
                            SearchIterator it = sr.getResults(start, count);
                            while (it.hasNext()) {
                                Entry e = it.next();
                                JSObject j = new JSObject();
                                j.put("title", e.getTitle());
                                j.put("path", e.getPath());
                                String snip = "";
                                try { snip = it.getSnippet(); } catch (Throwable ignored) { }
                                j.put("snippet", snip == null ? "" : snip);
                                arr.put(j);
                            }
                            se.dispose();
                        } else {
                            // Sem índice completo: cai na busca por título.
                            SuggestionSearcher ss = new SuggestionSearcher(o.archive);
                            SuggestionIterator it = ss.suggest(text).getResults(start, count);
                            while (it.hasNext()) {
                                SuggestionItem x = it.next();
                                JSObject j = new JSObject();
                                j.put("title", x.getTitle());
                                j.put("path", x.getPath());
                                j.put("snippet", x.hasSnippet() ? x.getSnippet() : "");
                                arr.put(j);
                                total++;
                            }
                            ss.dispose();
                        }
                    }
                }
                JSObject r = new JSObject();
                r.put("total", total);
                r.put("results", arr);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void random(PluginCall call) {
        if (!ready(call)) return;
        String id = call.getString("id", "");
        io.execute(() -> {
            try {
                ZimStore.Opened o = store.byId(id);
                if (o == null) { call.reject("livro não encontrado"); return; }
                JSObject r = new JSObject();
                synchronized (o) {
                    r.put("path", o.archive.getRandomEntry().getItem(true).getPath());
                }
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    // ---- catálogo oficial do Kiwix ----

    private static final String CATALOG = "https://library.kiwix.org/";

    @PluginMethod
    public void catalog(PluginCall call) {
        String query = call.getString("query", "count=-1");
        io.execute(() -> {
            HttpURLConnection c = null;
            try {
                URL url = new URL(CATALOG + "catalog/v2/entries?" + query);
                c = (HttpURLConnection) url.openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(60000);
                c.setRequestProperty("Accept", "application/atom+xml");
                if (c.getResponseCode() != 200) {
                    call.reject("catálogo respondeu " + c.getResponseCode());
                    return;
                }
                try (InputStream in = c.getInputStream()) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    JSObject r = new JSObject();
                    r.put("xml", new String(out.toByteArray(), StandardCharsets.UTF_8));
                    r.put("base", CATALOG);
                    call.resolve(r);
                }
            } catch (Throwable e) {
                call.reject("Sem internet ou catálogo fora do ar: " + e.getMessage());
            } finally {
                if (c != null) c.disconnect();
            }
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url", "");
        String title = call.getString("title", "ZIM");
        Uri u = Uri.parse(url);
        if (!"https".equals(u.getScheme()) || u.getHost() == null || !(u.getHost().equals("download.kiwix.org") || u.getHost().endsWith(".kiwix.org"))) {
            call.reject("Só baixo do catálogo oficial do Kiwix.");
            return;
        }
        String name = u.getLastPathSegment();
        if (name == null || !name.endsWith(".zim") || name.contains("/") || name.startsWith(".")) {
            call.reject("Nome de arquivo inválido.");
            return;
        }
        File dir = store.downloadDir();
        File part = new File(dir, name + ".part");
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Request r = new DownloadManager.Request(u)
            .setTitle(title)
            .setDescription("Estoa · Biblioteca")
            .setDestinationUri(Uri.fromFile(part))
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setAllowedOverMetered(call.getBoolean("metered", true));
        long id = dm.enqueue(r);
        try {
            JSONObject j = new JSONObject();
            j.put("title", title);
            j.put("name", name);
            j.put("dir", dir.getAbsolutePath());
            dl.edit().putString(String.valueOf(id), j.toString()).apply();
        } catch (Exception ignored) { }
        JSObject res = new JSObject();
        res.put("id", id);
        call.resolve(res);
    }

    /** Downloads concluídos: tira o .part do nome. Falhos: apaga o pedaço. */
    private synchronized JSArray checkDownloads() {
        JSArray arr = new JSArray();
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        Iterator<String> keys = dl.getAll().keySet().iterator();
        SharedPreferences.Editor ed = dl.edit();
        while (keys.hasNext()) {
            String k = keys.next();
            long id = Long.parseLong(k);
            JSONObject meta;
            try { meta = new JSONObject(dl.getString(k, "{}")); } catch (Exception e) { ed.remove(k); continue; }
            String name = meta.optString("name");
            File dir = new File(meta.optString("dir"));
            File part = new File(dir, name + ".part");
            File fin = new File(dir, name);
            int status = -1;
            long done = 0, total = 0;
            try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(id))) {
                if (c != null && c.moveToFirst()) {
                    status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                }
            } catch (Exception ignored) { }
            String st;
            if (status == DownloadManager.STATUS_SUCCESSFUL) {
                if (part.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    part.renameTo(fin);
                }
                st = "done";
                ed.remove(k);
            } else if (status == DownloadManager.STATUS_FAILED || status == -1) {
                //noinspection ResultOfMethodCallIgnored
                part.delete();
                st = "failed";
                ed.remove(k);
            } else if (status == DownloadManager.STATUS_PAUSED) {
                st = "paused";
            } else if (status == DownloadManager.STATUS_PENDING) {
                st = "pending";
            } else {
                st = "running";
            }
            JSObject j = new JSObject();
            j.put("id", id);
            j.put("title", meta.optString("title"));
            j.put("fileName", name);
            j.put("status", st);
            j.put("done", done);
            j.put("total", total);
            arr.put(j);
        }
        ed.apply();
        return arr;
    }

    @PluginMethod
    public void downloads(PluginCall call) {
        io.execute(() -> {
            JSObject r = new JSObject();
            r.put("items", checkDownloads());
            call.resolve(r);
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        long id = call.getLong("id", -1L);
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        dm.remove(id);
        dl.edit().remove(String.valueOf(id)).apply();
        call.resolve();
    }
}
