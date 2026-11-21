package com.atx.launcher

import android.content.Context
import java.io.File

enum class Section(val label: String) {
    RECENT("RECENTES"),
    ANDROID("ANDROID"),
    PSP("PSP"),
    PS1("PS1"),
    PS2("PS2"),
    XBOX("XBOX"),
    APPS("APPS")
}

class Game(
    val id: String,
    val title: String,
    val section: Section,
    val file: File? = null,
    val pkg: String? = null,
    val activity: String? = null
) {
    @Volatile var cover: File? = null
    /** 0 = não verificado, 1 = sem capa local, 2 = busca concluída */
    @Volatile var coverState: Int = 0
}

class Prefs(ctx: Context) {
    private val sp = ctx.getSharedPreferences("launcher", Context.MODE_PRIVATE)

    var romRoot: String?
        get() = sp.getString("romRoot", null)
        set(v) { sp.edit().putString("romRoot", v).apply() }

    var onlineCovers: Boolean
        get() = sp.getBoolean("online", true)
        set(v) { sp.edit().putBoolean("online", v).apply() }

    var lastSection: String?
        get() = sp.getString("lastSection", null)
        set(v) { sp.edit().putString("lastSection", v).apply() }

    fun emu(sec: Section): String = sp.getString("emu_" + sec.name, "auto") ?: "auto"
    fun setEmu(sec: Section, v: String) { sp.edit().putString("emu_" + sec.name, v).apply() }

    fun forcedGames(): Set<String> = HashSet(sp.getStringSet("forceGame", emptySet()) ?: emptySet())
    fun forcedApps(): Set<String> = HashSet(sp.getStringSet("forceApp", emptySet()) ?: emptySet())

    fun markAsGame(pkg: String, game: Boolean) {
        val g = forcedGames().toMutableSet()
        val a = forcedApps().toMutableSet()
        if (game) { g.add(pkg); a.remove(pkg) } else { a.add(pkg); g.remove(pkg) }
        sp.edit().putStringSet("forceGame", g).putStringSet("forceApp", a).apply()
    }

    /** Lista de ids recentes, do mais novo para o mais antigo. */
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
