package com.atx.launcher

import android.content.Context
import java.io.File

enum class Section(val label: String) {
    GAMES("JOGOS"),
    FAVORITES("FAVORITOS"),
    APPS("APPS")
}

/** Sistema de uma ROM. Todos rodam no emulador interno (núcleos libretro dentro do APK). */
enum class Platform(
    val label: String,
    val section: Section,
    val folders: Set<String>,
    val exts: Set<String>,
    val thumbs: List<String>,
    val core: String?,
    val crop: Boolean = false
) {
    PSP("PSP", Section.GAMES, setOf("psp", "playstation portable"),
        setOf("iso", "cso", "zso", "pbp", "chd"), listOf("Sony_-_PlayStation_Portable"), "ppsspp", true),
    NES("NES", Section.GAMES, setOf("nes", "famicom", "fc", "nintendo nes"),
        setOf("nes", "fds", "unf", "unif"), listOf("Nintendo_-_Nintendo_Entertainment_System"), "fceumm"),
    SNES("SNES", Section.GAMES, setOf("snes", "sfc", "super nintendo", "super famicom", "supernes"),
        setOf("sfc", "smc", "swc", "fig"), listOf("Nintendo_-_Super_Nintendo_Entertainment_System"), "snes9x");

    /** Arquivo do núcleo libretro empacotado no APK (jniLibs). */
    val coreLib: String? get() = core?.let { "lib${it}_libretro_android.so" }
}

class Game(
    val id: String,
    val title: String,
    val section: Section,
    val file: File? = null,
    val pkg: String? = null,
    val activity: String? = null,
    val platform: Platform? = null,
    val root: File? = null,
    /** Nome da pasta própria do jogo (ROMs/Nome do Jogo/jogo.iso), se houver. */
    val altName: String? = null,
    /** Jogo embutido no XLauncher (ex.: "salto"). */
    val builtin: String? = null
) {
    @Volatile var cover: File? = null
    /** 0 = não verificado, 1 = sem capa local, 2 = busca concluída */
    @Volatile var coverState: Int = 0
}

class Prefs(ctx: Context) {
    private val sp = ctx.getSharedPreferences("launcher", Context.MODE_PRIVATE)

    /** Pastas de ROMs escolhidas pelo usuário (vazia = detecção automática). */
    var romFolders: List<String>
        get() {
            val raw = sp.getString("romFolders", null)
            if (raw == null) {
                // migra a configuração antiga (uma pasta)
                val old = sp.getString("romRoot", null)
                return if (old != null) listOf(old) else emptyList()
            }
            return raw.split('\n').filter { it.isNotBlank() }
        }
        set(v) { sp.edit().putString("romFolders", v.distinct().joinToString("\n")).apply() }

    var onlineCovers: Boolean
        get() = sp.getBoolean("online", true)
        set(v) { sp.edit().putBoolean("online", v).apply() }

    var lastSection: String?
        get() = sp.getString("lastSection", null)
        set(v) { sp.edit().putString("lastSection", v).apply() }

    var sounds: Boolean
        get() = sp.getBoolean("sounds", true)
        set(v) { sp.edit().putBoolean("sounds", v).apply() }

    var askedUsage: Boolean
        get() = sp.getBoolean("askedUsage", false)
        set(v) { sp.edit().putBoolean("askedUsage", v).apply() }

    var askedHome: Boolean
        get() = sp.getBoolean("askedHome", false)
        set(v) { sp.edit().putBoolean("askedHome", v).apply() }

    fun emu(p: Platform): String = sp.getString("emu_" + p.name, "auto") ?: "auto"
    fun setEmu(p: Platform, v: String) { sp.edit().putString("emu_" + p.name, v).apply() }

    fun forcedGames(): Set<String> = HashSet(sp.getStringSet("forceGame", emptySet()) ?: emptySet())
    fun forcedApps(): Set<String> = HashSet(sp.getStringSet("forceApp", emptySet()) ?: emptySet())

    fun markAsGame(pkg: String, game: Boolean) {
        val g = forcedGames().toMutableSet()
        val a = forcedApps().toMutableSet()
        if (game) { g.add(pkg); a.remove(pkg) } else { a.add(pkg); g.remove(pkg) }
        sp.edit().putStringSet("forceGame", g).putStringSet("forceApp", a).apply()
    }

    /** Apps fixados na aba APPS, na ordem em que foram adicionados. */
    fun appsTab(): List<String> = (sp.getString("appsTab", "") ?: "").split('\n').filter { it.isNotBlank() }

    fun setInAppsTab(pkg: String, on: Boolean) {
        val l = appsTab().toMutableList()
        l.remove(pkg)
        if (on) l.add(pkg)
        sp.edit().putString("appsTab", l.joinToString("\n")).apply()
    }

    fun favorites(): Set<String> = HashSet(sp.getStringSet("favorites", emptySet()) ?: emptySet())
    fun isFavorite(id: String) = id in (sp.getStringSet("favorites", emptySet()) ?: emptySet())
    /** Alterna a estrela; devolve o novo estado. */
    fun toggleFavorite(id: String): Boolean {
        val f = favorites().toMutableSet()
        val now = if (id in f) { f.remove(id); false } else { f.add(id); true }
        sp.edit().putStringSet("favorites", f).apply()
        return now
    }

    fun recent(): List<String> {
        val raw = sp.getString("recent", "") ?: ""
        return raw.split('\n').filter { it.isNotBlank() }
    }

    fun addRecent(id: String) {
        val list = recent().toMutableList()
        list.remove(id)
        list.add(0, id)
        sp.edit().putString("recent", list.take(15).joinToString("\n")).apply()
    }
}
