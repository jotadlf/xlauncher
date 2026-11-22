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

    /** Brilho da tela no app (0.05–1); -1 = brilho do sistema. */
    fun brightness(c: Context): Float = sp(c).getFloat("brightness", -1f)
    fun setBrightness(c: Context, v: Float) { sp(c).edit().putFloat("brightness", v).apply() }

    fun applyBrightness(a: android.app.Activity, v: Float = brightness(a)) {
        val lp = a.window.attributes
        lp.screenBrightness = if (v < 0f) android.view.WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE else v.coerceIn(0.03f, 1f)
        a.window.attributes = lp
    }

    /** Controle na tela: 0 = automático (some com controle físico), 1 = sempre, 2 = nunca. */
    val padNames = listOf("Automático", "Sempre", "Nunca")
    fun padMode(c: Context): Int = sp(c).getInt("pad", 0).coerceIn(0, 2)
    fun setPadMode(c: Context, v: Int) { sp(c).edit().putInt("pad", v).commit() }
    fun padAnalog(c: Context): Boolean = sp(c).getBoolean("padAnalog", false)
    fun setPadAnalog(c: Context, v: Boolean) { sp(c).edit().putBoolean("padAnalog", v).commit() }
}
