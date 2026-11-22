package com.atx.launcher

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.Normalizer
import java.util.Locale

object Images {
    private val mem = object : LruCache<String, Bitmap>(((Runtime.getRuntime().maxMemory() / 1024) / 8).toInt()) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount / 1024
    }

    fun get(key: String): Bitmap? = mem.get(key)
    fun put(key: String, b: Bitmap) { mem.put(key, b) }
    fun clear() { mem.evictAll() }

    fun decode(f: File, reqW: Int): Bitmap? {
        return try {
            val o = BitmapFactory.Options()
            o.inJustDecodeBounds = true
            BitmapFactory.decodeFile(f.absolutePath, o)
            if (o.outWidth <= 0) return null
            var s = 1
            while (o.outWidth / (s * 2) >= reqW) s *= 2
            val o2 = BitmapFactory.Options()
            o2.inSampleSize = s
            o2.inPreferredConfig = Bitmap.Config.RGB_565
            BitmapFactory.decodeFile(f.absolutePath, o2)
        } catch (_: Throwable) {
            null
        }
    }
}

/**
 * Capas: 1) imagem local ao lado da ROM ou em ROMs/covers;
 * 2) cache do app; 3) download da base libretro-thumbnails (GitHub).
 */
class CoverManager(ctx: Context) {
    private val cacheDir = File(ctx.filesDir, "covers")
    private val indexDir = File(ctx.filesDir, "index")
    private val indexes = HashMap<String, Index>()
    private val lock = Any()

    private class Index(val names: Set<String>, val byNorm: Map<String, List<String>>, val branch: String)

    private fun repos(g: Game): List<String> = g.platform?.thumbs ?: emptyList()

    fun supportsOnline(g: Game) = g.file != null && repos(g).isNotEmpty()

    private val imgExt = listOf("png", "jpg", "jpeg", "webp")

    private fun safe(s: String) = s.replace(Regex("[^A-Za-z0-9._ -]"), "_")

    fun resolve(g: Game, online: Boolean): File? {
        val root = g.root
        val f = g.file ?: return null
        val base = f.nameWithoutExtension
        val dir = f.parentFile
        val dirs = ArrayList<File>()
        if (dir != null) {
            dirs.add(dir)
            dirs.add(File(dir, "covers"))
            dirs.add(File(dir, "media/covers"))
            dirs.add(File(dir, "media/box2dfront"))
        }
        if (root != null) {
            g.platform?.let { dirs.add(File(root, "covers/" + Library.systemFolder(it))) }
            dirs.add(File(root, "covers"))
        }
        val names = listOfNotNull(base, g.title, g.altName).distinct()
        for (d in dirs) for (n in names) for (e in imgExt) {
            val c = File(d, "$n.$e")
            if (c.isFile && c.length() > 0) return c
        }
        // Pasta própria do jogo: qualquer imagem serve (prioriza cover/capa/box/front).
        if (g.altName != null && dir != null) {
            val bgTags = listOf("background", "fanart", "wallpaper", "snap", "screen")
            val imgs = dir.listFiles()?.filter {
                it.isFile && it.extension.lowercase(Locale.ROOT) in imgExt && it.length() > 0 &&
                    bgTags.none { t -> it.nameWithoutExtension.lowercase(Locale.ROOT).contains(t) }
            }.orEmpty()
            val pref = listOf("cover", "capa", "box", "front", "folder", "poster")
            val best = imgs.firstOrNull { i -> pref.any { i.name.lowercase(Locale.ROOT).contains(it) } } ?: imgs.firstOrNull()
            if (best != null) return best
        }

        val sub = File(cacheDir, g.platform?.name ?: g.section.name)
        val key = keyFor(g)
        val cached = File(sub, "$key.jpg")
        if (cached.isFile && cached.length() > 0) return cached
        val miss = File(sub, "$key.miss")
        if (!online || miss.exists()) return null

        var anyIndex = false
        for (repo in repos(g)) {
            val idx = index(repo) ?: continue
            anyIndex = true
            val name = match(idx, base) ?: g.altName?.let { match(idx, it) } ?: continue
            if (download(repo, idx.branch, "Named_Boxarts", name, cached, 360)) return cached
        }
        if (anyIndex) {
            try { sub.mkdirs(); miss.createNewFile() } catch (_: Exception) { }
        }
        return null
    }

    private fun keyFor(g: Game): String {
        val base = g.file?.nameWithoutExtension ?: g.id
        return safe(g.altName ?: base).take(80) + "_" + Integer.toHexString(g.id.hashCode())
    }

    /**
     * Imagem de fundo do jogo: 1) background/fanart local; 2) cache;
     * 3) screenshot (Named_Snaps) ou tela-título (Named_Titles) da base libretro.
     */
    fun resolveBackground(g: Game, online: Boolean): File? {
        val f = g.file ?: return null
        val dir = f.parentFile
        val base = f.nameWithoutExtension
        val names = listOfNotNull(base, g.title, g.altName).distinct()
        val root = g.root
        val dirs = ArrayList<File>()
        if (root != null) {
            g.platform?.let { dirs.add(File(root, "backgrounds/" + Library.systemFolder(it))) }
            dirs.add(File(root, "backgrounds"))
        }
        for (d in dirs) for (n in names) for (e in imgExt) {
            val c = File(d, "$n.$e")
            if (c.isFile && c.length() > 0) return c
        }
        if (dir != null) {
            val tags = listOf("background", "fanart", "wallpaper", "bg", "snap", "screen")
            val imgs = dir.listFiles()?.filter { it.isFile && it.extension.lowercase(Locale.ROOT) in imgExt }.orEmpty()
            imgs.firstOrNull { i -> val n = i.nameWithoutExtension.lowercase(Locale.ROOT); tags.any { n.contains(it) } }?.let { return it }
        }

        val sub = File(cacheDir, "bg/" + (g.platform?.name ?: "X"))
        val key = keyFor(g)
        val cached = File(sub, "$key.jpg")
        if (cached.isFile && cached.length() > 0) return cached
        val miss = File(sub, "$key.miss")
        if (!online || miss.exists()) return null

        var anyIndex = false
        for (repo in repos(g)) {
            val idx = index(repo) ?: continue
            anyIndex = true
            val name = match(idx, base) ?: g.altName?.let { match(idx, it) } ?: continue
            for (folder in listOf("Named_Snaps", "Named_Titles")) {
                if (download(repo, idx.branch, folder, name, cached, 640)) return cached
            }
        }
        if (anyIndex) {
            try { sub.mkdirs(); miss.createNewFile() } catch (_: Exception) { }
        }
        return null
    }

    // ---------- jogos Android: arte da Play Store

    private fun appLocal(g: Game, roots: List<File>, folder: String): File? {
        val names = listOfNotNull(g.pkg, g.title, safe(g.title)).distinct()
        for (r in roots) for (n in names) for (e in imgExt) {
            val c = File(r, "$folder/android/$n.$e")
            if (c.isFile && c.length() > 0) return c
        }
        return null
    }

    private val shotRegex = Regex("https://play-lh\\.googleusercontent\\.com/[A-Za-z0-9_\\-]+(?==w526-h296)")

    /** Arte do jogo Android: imagem local ou 1ª imagem da página do app na Play Store. */
    fun resolveApp(g: Game, roots: List<File>, online: Boolean): File? {
        val pkg = g.pkg ?: return null
        appLocal(g, roots, "covers")?.let { return it }
        val sub = File(cacheDir, "ANDROID")
        val cached = File(sub, safe(pkg) + ".jpg")
        if (cached.isFile && cached.length() > 0) return cached
        val miss = File(sub, safe(pkg) + ".miss")
        if (!online || miss.exists()) return null
        val html = httpText("https://play.google.com/store/apps/details?id=$pkg&hl=en&gl=US", github = false)
        if (html == null) {
            // 404 = app fora da Play Store (instalado por APK): não tenta de novo
            if (lastCode.get() == 404) try { sub.mkdirs(); miss.createNewFile() } catch (_: Exception) { }
            return null
        }
        val shot = shotRegex.find(html)?.value
        if (shot != null && downloadUrl("$shot=w1280-h720", cached, 1280)) return cached
        try { sub.mkdirs(); miss.createNewFile() } catch (_: Exception) { }
        return null
    }

    fun resolveAppBackground(g: Game, roots: List<File>, online: Boolean): File? =
        appLocal(g, roots, "backgrounds") ?: resolveApp(g, roots, online)

    fun clearCache() {
        synchronized(lock) { indexes.clear() }
        cacheDir.deleteRecursively()
        indexDir.deleteRecursively()
    }

    // ---------- índice de nomes ----------

    private fun index(repo: String): Index? {
        synchronized(lock) {
            indexes[repo]?.let { return it }
            val file = File(indexDir, "$repo.txt")
            var branch = "master"
            var names: List<String>? = null
            if (file.isFile) {
                val lines = try { file.readLines() } catch (_: Exception) { emptyList<String>() }
                if (lines.size > 1) { branch = lines[0]; names = lines.drop(1) }
            }
            if (names == null) {
                val r = fetchIndex(repo) ?: return null
                branch = r.first
                names = r.second
                try {
                    indexDir.mkdirs()
                    file.writeText(branch + "\n" + names.joinToString("\n"))
                } catch (_: Exception) { }
            }
            val byNorm = HashMap<String, MutableList<String>>()
            for (n in names) {
                val k = norm(n)
                if (k.isNotEmpty()) byNorm.getOrPut(k) { ArrayList() }.add(n)
            }
            val idx = Index(names.toHashSet(), byNorm, branch)
            indexes[repo] = idx
            return idx
        }
    }

    private val shaRegex = Regex("\"path\"\\s*:\\s*\"Named_Boxarts\"[^}]*?\"sha\"\\s*:\\s*\"([0-9a-f]+)\"")
    private val pathRegex = Regex("\"path\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"")

    private fun fetchIndex(repo: String): Pair<String, List<String>>? {
        for (branch in listOf("master", "main")) {
            val rootJson = httpText("https://api.github.com/repos/libretro-thumbnails/$repo/git/trees/$branch") ?: continue
            val sha = shaRegex.find(rootJson)?.groupValues?.get(1) ?: continue
            val tree = httpText("https://api.github.com/repos/libretro-thumbnails/$repo/git/trees/$sha") ?: return null
            val names = ArrayList<String>()
            for (m in pathRegex.findAll(tree)) {
                val p = unescape(m.groupValues[1])
                if (p.endsWith(".png", ignoreCase = true)) names.add(p.substring(0, p.length - 4))
            }
            if (names.isEmpty()) return null
            return branch to names
        }
        return null
    }

    private fun unescape(s: String): String {
        if (!s.contains('\\')) return s
        val sb = StringBuilder()
        var i = 0
        while (i < s.length) {
            val c = s[i]
            if (c == '\\' && i + 1 < s.length) {
                val n = s[i + 1]
                if (n == 'u' && i + 5 < s.length) {
                    val code = s.substring(i + 2, i + 6).toIntOrNull(16)
                    if (code != null) { sb.append(code.toChar()); i += 6; continue }
                }
                sb.append(n)
                i += 2
            } else {
                sb.append(c)
                i++
            }
        }
        return sb.toString()
    }

    // ---------- correspondência de nomes ----------

    private val bracket = Regex("\\([^)]*\\)|\\[[^\\]]*\\]")
    private val nonAlnum = Regex("[^a-z0-9]")
    private val marks = Regex("\\p{Mn}+")

    private fun norm(s: String): String {
        var t = Normalizer.normalize(s, Normalizer.Form.NFD).replace(marks, "")
        t = t.lowercase(Locale.ROOT).replace(bracket, " ").replace("&", "and")
        return t.replace(nonAlnum, "")
    }

    private fun match(idx: Index, base: String): String? {
        val sanitized = base.replace(Regex("[&*/:`<>?\\\\|\"]"), "_")
        if (sanitized in idx.names) return sanitized
        val k = norm(base)
        if (k.length < 2) return null
        val exact = idx.byNorm[k]
        if (exact != null && exact.isNotEmpty()) return pick(exact, base)
        if (k.length < 6) return null
        var best: List<String>? = null
        var bestLen = Int.MAX_VALUE
        for ((nk, list) in idx.byNorm) {
            if (nk.startsWith(k) && nk.length < bestLen) { best = list; bestLen = nk.length }
        }
        return best?.let { pick(it, base) }
    }

    private fun pick(list: List<String>, base: String): String {
        val b = base.lowercase(Locale.ROOT)
        for (r in listOf("brazil", "usa", "europe", "japan", "world")) {
            if (b.contains(r)) list.firstOrNull { it.lowercase(Locale.ROOT).contains(r) }?.let { return it }
        }
        for (r in listOf("(usa", "(world", "(europe", "(brazil", "(japan")) {
            list.firstOrNull { it.lowercase(Locale.ROOT).contains(r) }?.let { return it }
        }
        return list.first()
    }

    // ---------- rede ----------

    /** Sem rede: evita novas tentativas por 30 min (economiza bateria). */
    @Volatile private var offlineUntil = 0L
    private fun offline() = System.currentTimeMillis() < offlineUntil
    private fun markOffline(e: Throwable) {
        if (e is java.io.IOException) offlineUntil = System.currentTimeMillis() + 30 * 60_000L
    }

    private fun open(url: String): HttpURLConnection {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 10000
        c.readTimeout = 25000
        c.setRequestProperty("User-Agent", "XLauncher-Android")
        return c
    }

    /** Código HTTP da última consulta nesta thread (0 = sem resposta). */
    private val lastCode = ThreadLocal<Int>()

    /** GitHub ou Play Store recusaram por excesso de consultas: pausa 1 h. */
    @Volatile private var githubBlockedUntil = 0L
    @Volatile private var playBlockedUntil = 0L

    private fun httpText(url: String, github: Boolean = true): String? {
        lastCode.set(0)
        if (offline()) return null
        val now = System.currentTimeMillis()
        if (github && now < githubBlockedUntil) return null
        if (!github && now < playBlockedUntil) return null
        var c: HttpURLConnection? = null
        return try {
            c = open(url)
            if (github) c.setRequestProperty("Accept", "application/vnd.github+json")
            else {
                c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36")
                c.setRequestProperty("Accept-Language", "en-US,en;q=0.8")
            }
            val code = c.responseCode
            lastCode.set(code)
            if (code == 403 || code == 429) {
                val until = System.currentTimeMillis() + 60 * 60_000L
                if (github) githubBlockedUntil = until else playBlockedUntil = until
            }
            if (code != 200) null
            else c.inputStream.bufferedReader().use { it.readText() }
        } catch (e: Throwable) {
            markOffline(e)
            null
        } finally {
            c?.disconnect()
        }
    }

    private fun download(repo: String, branch: String, folder: String, name: String, dest: File, maxW: Int): Boolean =
        downloadUrl("https://raw.githubusercontent.com/libretro-thumbnails/$repo/$branch/$folder/" +
            URLEncoder.encode(name, "UTF-8").replace("+", "%20") + ".png", dest, maxW)

    private fun downloadUrl(url: String, dest: File, maxW: Int): Boolean {
        if (offline()) return false
        var c: HttpURLConnection? = null
        try {
            c = open(url)
            if (c.responseCode != 200) return false
            val bytes = c.inputStream.use { it.readBytes() }
            val o = BitmapFactory.Options()
            o.inJustDecodeBounds = true
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)
            if (o.outWidth <= 0) return false
            var s = 1
            while (o.outWidth / (s * 2) >= maxW) s *= 2
            val o2 = BitmapFactory.Options()
            o2.inSampleSize = s
            val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o2) ?: return false
            dest.parentFile?.mkdirs()
            val tmp = File(dest.parentFile, dest.name + ".tmp")
            FileOutputStream(tmp).use { bmp.compress(Bitmap.CompressFormat.JPEG, 85, it) }
            bmp.recycle()
            return tmp.renameTo(dest)
        } catch (e: Throwable) {
            markOffline(e)
            return false
        } finally {
            c?.disconnect()
        }
    }
}
