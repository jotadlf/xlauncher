package com.atx.launcher

import android.content.Context
import java.io.File

enum class Section(val label: String) {
    RECENT("RECENTES"),
    ANDROID("ANDROID"),
    RETRO("RETRÔ"),
    PSP("PSP"),
    PS1("PS1"),
    PS2("PS2"),
    XBOX("XBOX"),
    APPS("APPS")
}

/** Sistema de uma ROM: pasta, extensões, base de capas e core do RetroArch. */
enum class Platform(
    val label: String,
    val section: Section,
    val folders: Set<String>,
    val exts: Set<String>,
    val thumbs: List<String>,
    val core: String?,
    val crop: Boolean = false
) {
    PSP("PSP", Section.PSP, setOf("psp", "playstation portable"),
        setOf("iso", "cso", "pbp", "chd", "zso"), listOf("Sony_-_PlayStation_Portable"), "ppsspp", true),
    PS1("PS1", Section.PS1, setOf("ps1", "psx", "ps", "playstation", "playstation1", "playstation 1"),
        setOf("cue", "bin", "chd", "pbp", "m3u", "img", "iso", "ecm", "mds", "ccd"), listOf("Sony_-_PlayStation"), "pcsx_rearmed"),
    PS2("PS2", Section.PS2, setOf("ps2", "playstation2", "playstation 2"),
        setOf("iso", "chd", "cso", "zso", "gz", "cue", "bin"), listOf("Sony_-_PlayStation_2"), null, true),
    XBOX("XBOX", Section.XBOX, setOf("xbox", "xbox360", "xbox 360", "xbox_360", "x360"),
        setOf("iso", "xiso", "xex", "zar"), listOf("Microsoft_-_Xbox", "Microsoft_-_Xbox_360"), null, true),

    NES("NES", Section.RETRO, setOf("nes", "famicom", "nintendo"),
        setOf("nes", "fds", "unf", "unif", "zip", "7z"), listOf("Nintendo_-_Nintendo_Entertainment_System"), "fceumm"),
    SNES("SNES", Section.RETRO, setOf("snes", "sfc", "supernintendo", "super nintendo", "super nes"),
        setOf("sfc", "smc", "fig", "swc", "zip", "7z"), listOf("Nintendo_-_Super_Nintendo_Entertainment_System"), "snes9x"),
    N64("N64", Section.RETRO, setOf("n64", "nintendo64", "nintendo 64"),
        setOf("z64", "n64", "v64", "zip", "7z"), listOf("Nintendo_-_Nintendo_64"), "mupen64plus_next_gles3"),
    GB("GB", Section.RETRO, setOf("gb", "gameboy", "game boy"),
        setOf("gb", "zip", "7z"), listOf("Nintendo_-_Game_Boy"), "gambatte"),
    GBC("GBC", Section.RETRO, setOf("gbc", "gameboycolor", "game boy color"),
        setOf("gbc", "gb", "zip", "7z"), listOf("Nintendo_-_Game_Boy_Color"), "gambatte"),
    GBA("GBA", Section.RETRO, setOf("gba", "gameboyadvance", "game boy advance"),
        setOf("gba", "zip", "7z"), listOf("Nintendo_-_Game_Boy_Advance"), "mgba"),
    NDS("NDS", Section.RETRO, setOf("nds", "ds", "nintendods", "nintendo ds"),
        setOf("nds", "zip", "7z"), listOf("Nintendo_-_Nintendo_DS"), "melonds"),
    MD("MEGA DRIVE", Section.RETRO, setOf("md", "megadrive", "mega drive", "genesis", "sega genesis"),
        setOf("md", "gen", "smd", "bin", "68k", "zip", "7z"), listOf("Sega_-_Mega_Drive_-_Genesis"), "genesis_plus_gx"),
    SMS("MASTER SYSTEM", Section.RETRO, setOf("sms", "mastersystem", "master system"),
        setOf("sms", "zip", "7z"), listOf("Sega_-_Master_System_-_Mark_III"), "genesis_plus_gx"),
    GG("GAME GEAR", Section.RETRO, setOf("gg", "gamegear", "game gear"),
        setOf("gg", "zip", "7z"), listOf("Sega_-_Game_Gear"), "genesis_plus_gx"),
    ARCADE("ARCADE", Section.RETRO, setOf("arcade", "mame", "fbneo", "fba", "neogeo", "cps1", "cps2"),
        setOf("zip", "7z"), listOf("FBNeo_-_Arcade_Games", "MAME"), "fbneo"),
    ATARI("ATARI 2600", Section.RETRO, setOf("atari", "atari2600", "atari 2600", "a2600"),
        setOf("a26", "bin", "zip"), listOf("Atari_-_2600"), "stella");

    companion object {
        /** Extensões que identificam o sistema mesmo fora de uma subpasta. */
        val byUniqueExt: Map<String, Platform> = mapOf(
            "nes" to NES, "fds" to NES, "sfc" to SNES, "smc" to SNES,
            "z64" to N64, "n64" to N64, "v64" to N64,
            "gb" to GB, "gbc" to GBC, "gba" to GBA, "nds" to NDS,
            "md" to MD, "gen" to MD, "smd" to MD, "sms" to SMS, "gg" to GG, "a26" to ATARI,
            "cso" to PSP, "pbp" to PSP
        )
    }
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
    val altName: String? = null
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
