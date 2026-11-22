package com.atx.launcher

import android.content.Context
import android.content.SharedPreferences

/** Ajustes de gráfico do emulador, compartilhados entre o launcher e o processo do emulador. */
object GraphicsPrefs {
    val qualityNames = listOf("Desempenho", "Equilibrado", "Alto", "Máximo")
    val filterNames = listOf("Suave", "Nítido", "Realce de bordas")

    @Suppress("DEPRECATION")
    private fun sp(c: Context): SharedPreferences = c.getSharedPreferences("emu", Context.MODE_MULTI_PROCESS)

    fun quality(c: Context): Int = sp(c).getInt("quality", 1).coerceIn(0, qualityNames.size - 1)
    fun setQuality(c: Context, v: Int) { sp(c).edit().putInt("quality", v).commit() }
    fun filter(c: Context): Int = sp(c).getInt("filter", 0).coerceIn(0, filterNames.size - 1)
    fun setFilter(c: Context, v: Int) { sp(c).edit().putInt("filter", v).commit() }

    /** Controle na tela: 0 = automático (some com controle físico), 1 = sempre, 2 = nunca. */
    val padNames = listOf("Automático", "Sempre", "Nunca")
    fun padMode(c: Context): Int = sp(c).getInt("pad", 0).coerceIn(0, 2)
    fun setPadMode(c: Context, v: Int) { sp(c).edit().putInt("pad", v).commit() }
    fun padAnalog(c: Context): Boolean = sp(c).getBoolean("padAnalog", false)
    fun setPadAnalog(c: Context, v: Boolean) { sp(c).edit().putBoolean("padAnalog", v).commit() }
}
