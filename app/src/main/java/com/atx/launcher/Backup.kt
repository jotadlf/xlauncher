package com.atx.launcher

import android.content.Context
import android.content.SharedPreferences
import android.os.Environment
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Cópia das configurações em Armazenamento/XLauncher/config/backup.json.
 * A pasta não é apagada ao desinstalar: ao reinstalar, tudo volta sozinho.
 */
object Backup {

    private val names = listOf("launcher", "emu", "playtime", "minigames")
    private const val CHECKED = "_backupChecked"

    @Suppress("DEPRECATION")
    fun root(): File = File(Environment.getExternalStorageDirectory(), "XLauncher")

    private fun file() = File(root(), "config/backup.json")

    @Suppress("DEPRECATION")
    private fun sp(c: Context, n: String): SharedPreferences = c.getSharedPreferences(n, Context.MODE_MULTI_PROCESS)

    /** Já conferiu se havia backup para restaurar (só então pode gravar backup novo). */
    fun checked(c: Context) = sp(c, "launcher").getBoolean(CHECKED, false)

    /** Na primeira abertura (com acesso aos arquivos): restaura o backup, se existir. Devolve true se restaurou. */
    fun restoreIfNeeded(c: Context): Boolean {
        if (checked(c)) return false
        val f = file()
        var restored = false
        if (f.isFile) {
            try {
                val root = JSONObject(f.readText())
                for (n in names) {
                    val o = root.optJSONObject(n) ?: continue
                    val e = sp(c, n).edit()
                    for (k in o.keys()) {
                        val item = o.optJSONObject(k) ?: continue
                        when (item.optString("t")) {
                            "s" -> e.putString(k, item.optString("v"))
                            "b" -> e.putBoolean(k, item.optBoolean("v"))
                            "i" -> e.putInt(k, item.optInt("v"))
                            "l" -> e.putLong(k, item.optLong("v"))
                            "f" -> e.putFloat(k, item.optDouble("v").toFloat())
                            "set" -> {
                                val arr = item.optJSONArray("v") ?: JSONArray()
                                e.putStringSet(k, (0 until arr.length()).map { arr.optString(it) }.toSet())
                            }
                        }
                    }
                    e.commit()
                }
                restored = true
            } catch (_: Exception) { }
        }
        sp(c, "launcher").edit().putBoolean(CHECKED, true).commit()
        return restored
    }

    /** Grava a cópia atual (atômico: arquivo temporário + renomear). */
    fun export(c: Context) {
        if (!checked(c)) return
        try {
            val root = JSONObject()
            for (n in names) {
                val o = JSONObject()
                for ((k, v) in sp(c, n).all) {
                    if (k == CHECKED) continue
                    val item = JSONObject()
                    when (v) {
                        is String -> { item.put("t", "s"); item.put("v", v) }
                        is Boolean -> { item.put("t", "b"); item.put("v", v) }
                        is Int -> { item.put("t", "i"); item.put("v", v) }
                        is Long -> { item.put("t", "l"); item.put("v", v) }
                        is Float -> { item.put("t", "f"); item.put("v", v.toDouble()) }
                        is Set<*> -> { item.put("t", "set"); item.put("v", JSONArray(v.map { it.toString() })) }
                        else -> continue
                    }
                    o.put(k, item)
                }
                root.put(n, o)
            }
            val f = file()
            f.parentFile?.mkdirs()
            val tmp = File(f.parentFile, f.name + ".tmp")
            tmp.writeText(root.toString(1))
            if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
        } catch (_: Exception) { }
    }
}
