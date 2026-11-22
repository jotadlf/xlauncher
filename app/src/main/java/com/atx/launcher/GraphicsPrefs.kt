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
}
