package com.atx.launcher

import android.content.Context
import android.graphics.Typeface
import androidx.core.content.res.ResourcesCompat

/** Fonte do app (Rajdhani, licença OFL). */
object Fonts {
    private var medium: Typeface? = null
    private var semi: Typeface? = null
    private var bold: Typeface? = null

    private fun load(c: Context, id: Int, fallback: Typeface): Typeface =
        try { ResourcesCompat.getFont(c, id) ?: fallback } catch (_: Exception) { fallback }

    fun medium(c: Context): Typeface = medium ?: load(c, R.font.rajdhani_medium, Typeface.DEFAULT).also { medium = it }
    fun semi(c: Context): Typeface = semi ?: load(c, R.font.rajdhani_semibold, Typeface.DEFAULT).also { semi = it }
    fun bold(c: Context): Typeface = bold ?: load(c, R.font.rajdhani_bold, Typeface.DEFAULT_BOLD).also { bold = it }
}
