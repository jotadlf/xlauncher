package com.atx.launcher

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.Build
import android.os.Environment
import java.io.File
import java.util.Locale

object Library {

    private val skipDirs = setOf("covers", "media", "saves", "states", "bios", "cheats", "textures", "android", "dcim", "thumbnails", "screenshots", "savestates", "memcards")

    /** Prefixos de pacotes de emuladores: nunca entram na seção de jogos. */
    private val emulatorPrefixes = listOf(
        "org.ppsspp.", "com.github.stenzek.", "com.epsxe.", "com.retroarch", "xyz.aethersx2.",
        "com.emulator.fpse", "org.dolphinemu.", "com.explusalpha.", "com.swordfish.lemuroid",
        "me.magnum.melonds", "org.citra.", "org.yuzu.", "skyline.", "com.antutu", "aenu.",
        "com.winlator", "info.cemu.", "com.fms.", "com.dsemu.", "com.reicast.", "io.github.lime3ds"
    )

    fun isEmulator(pkg: String) = emulatorPrefixes.any { pkg.startsWith(it) }

    fun defaultRomRoot(): File? {
        val names = listOf("ROMs", "roms", "Roms", "ROMS", "Games", "games", "Jogos", "jogos", "Emulation", "emulation")
        val bases = ArrayList<File>()
        @Suppress("DEPRECATION")
        bases.add(Environment.getExternalStorageDirectory())
        File("/storage").listFiles()?.forEach {
            if (it.isDirectory && it.name != "emulated" && it.name != "self") bases.add(it)
        }
        for (b in bases) for (n in names) {
            val f = File(b, n)
            if (f.isDirectory) return f
        }
        return null
    }

    fun systemFolder(p: Platform): String = p.name.lowercase(Locale.ROOT)

    private fun platformForFolder(name: String): Platform? {
        val n = name.lowercase(Locale.ROOT).replace('_', ' ').replace('-', ' ').trim()
        return Platform.values().firstOrNull { n in it.folders || n.replace(" ", "") in it.folders }
    }

    /**
     * Lê todas as pastas de ROMs, em qualquer profundidade.
     * O sistema vem do nome da pasta (psp, snes…) ou, se não houver, do próprio arquivo.
     */
    fun scanRoms(roots: List<File>): Map<Section, List<Game>> {
        val out = HashMap<Section, MutableList<Game>>()
        val seen = HashSet<String>()
        fun add(g: Game) { if (seen.add(g.id)) out.getOrPut(g.section) { ArrayList() }.add(g) }

        for (root in roots) walk(root, platformForFolder(root.name), root, 0, ::add)

        for ((sec, l) in out) {
            if (sec == Section.RETRO) l.sortWith(compareBy<Game>({ it.platform?.ordinal ?: 0 }, { it.title.lowercase(Locale.ROOT) }))
            else l.sortBy { it.title.lowercase(Locale.ROOT) }
        }
        return out
    }

    private fun walk(dir: File, hint: Platform?, root: File, depth: Int, add: (Game) -> Unit) {
        val files = dir.listFiles() ?: return
        val found = ArrayList<Pair<File, Platform>>()
        for (f in files) {
            if (f.name.startsWith(".")) continue
            if (f.isDirectory) {
                if (depth < 6 && f.name.lowercase(Locale.ROOT) !in skipDirs) {
                    walk(f, platformForFolder(f.name) ?: hint, root, depth + 1, add)
                }
                continue
            }
            val e = f.extension.lowercase(Locale.ROOT)
            if (e !in Detect.allExts) continue
            val p = Detect.platform(f, hint) ?: continue
            found.add(f to p)
        }
        if (found.isEmpty()) return

        // Arquivos citados por .m3u / .cue (discos e trilhas) não aparecem sozinhos.
        val referenced = HashSet<String>()
        for ((f, _) in found) {
            val e = f.extension.lowercase(Locale.ROOT)
            if ((e == "m3u" || e == "cue") && f.length() < 64 * 1024) {
                try {
                    f.forEachLine { line ->
                        val t = line.trim()
                        if (e == "m3u") {
                            if (t.isNotEmpty() && !t.startsWith("#")) referenced.add(File(t).name.lowercase(Locale.ROOT))
                        } else if (t.startsWith("FILE", ignoreCase = true)) {
                            val q1 = t.indexOf('"')
                            val q2 = t.lastIndexOf('"')
                            if (q1 >= 0 && q2 > q1) referenced.add(File(t.substring(q1 + 1, q2)).name.lowercase(Locale.ROOT))
                        }
                    }
                } catch (_: Exception) { }
            }
        }
        val games = found.filter { it.first.name.lowercase(Locale.ROOT) !in referenced }
        // Pasta própria do jogo: um único jogo numa pasta que não é de sistema.
        val ownFolder = depth > 0 && platformForFolder(dir.name) == null && games.size == 1
        for ((f, p) in games) {
            val title = if (ownFolder) cleanTitle(dir.name) else cleanTitle(f.nameWithoutExtension)
            add(Game("rom:" + f.absolutePath, title, p.section, file = f, platform = p, root = root,
                altName = if (ownFolder) dir.name else null))
        }
    }

    private val bracketRegex = Regex("\\([^)]*\\)|\\[[^\\]]*\\]")
    private val spaceRegex = Regex("\\s+")

    fun cleanTitle(base: String): String {
        val t = base.replace(bracketRegex, " ").replace('_', ' ').replace(spaceRegex, " ").trim()
        return if (t.isEmpty()) base else t
    }

    /** Retorna (jogos Android, outros apps). */
    fun scanApps(ctx: Context, prefs: Prefs): Pair<List<Game>, List<Game>> {
        val pm = ctx.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val res = try { pm.queryIntentActivities(intent, 0) } catch (_: Exception) { emptyList<android.content.pm.ResolveInfo>() }
        val forcedGame = prefs.forcedGames()
        val forcedApp = prefs.forcedApps()
        val games = ArrayList<Game>()
        val apps = ArrayList<Game>()
        val seen = HashSet<String>()
        for (ri in res) {
            val ai = ri.activityInfo ?: continue
            val pkg = ai.packageName
            if (pkg == ctx.packageName) continue
            val id = "app:$pkg/${ai.name}"
            if (!seen.add(id)) continue
            val label = try { ri.loadLabel(pm)?.toString() } catch (_: Exception) { null } ?: pkg
            val app = ai.applicationInfo
            @Suppress("DEPRECATION")
            val flagGame = app != null && (app.flags and ApplicationInfo.FLAG_IS_GAME) != 0
            val catGame = Build.VERSION.SDK_INT >= 26 && app != null && app.category == ApplicationInfo.CATEGORY_GAME
            val isGame = when {
                pkg in forcedGame -> true
                pkg in forcedApp -> false
                isEmulator(pkg) -> false
                else -> flagGame || catGame
            }
            val sec = if (isGame) Section.ANDROID else Section.APPS
            val g = Game(id, label, sec, pkg = pkg, activity = ai.name)
            if (isGame) games.add(g) else apps.add(g)
        }
        games.sortBy { it.title.lowercase(Locale.ROOT) }
        apps.sortBy { it.title.lowercase(Locale.ROOT) }
        return games to apps
    }
}
