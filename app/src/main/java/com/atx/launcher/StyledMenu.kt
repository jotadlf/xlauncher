package com.atx.launcher

import android.app.Activity
import android.app.Dialog
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Modal central: painel escuro translúcido (com desfoque atrás no Android 12+),
 * fonte Rajdhani, item em foco destacado e valor alinhado à direita.
 */
object StyledMenu {

    private fun dp(a: Activity, v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), a.resources.displayMetrics).toInt()

    private fun rowBg(a: Activity): android.graphics.drawable.Drawable {
        val focused = GradientDrawable().apply {
            cornerRadius = dp(a, 14).toFloat()
            setColor(0x337CC4FF)
            setStroke(dp(a, 1), 0xFF7CC4FF.toInt())
        }
        val pressed = GradientDrawable().apply {
            cornerRadius = dp(a, 14).toFloat()
            setColor(0x22FFFFFF)
        }
        return android.graphics.drawable.StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), focused)
            addState(intArrayOf(android.R.attr.state_pressed), pressed)
            addState(intArrayOf(), android.graphics.drawable.ColorDrawable(0))
        }
    }

    fun show(
        a: Activity,
        titleText: String,
        entries: List<Pair<String, () -> Unit>>,
        focus: Int = 0,
        onFocus: (() -> Unit)? = null,
        onPick: ((Int) -> Unit)? = null,
        onDismiss: (() -> Unit)? = null,
        message: String? = null
    ): Dialog {
        val d = Dialog(a, R.style.XLMenu)

        val panel = LinearLayout(a)
        panel.orientation = LinearLayout.VERTICAL
        panel.background = GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(0xE01C1E26.toInt(), 0xE00D0E12.toInt())
        ).apply {
            cornerRadius = dp(a, 24).toFloat()
            setStroke(dp(a, 1), 0x2EFFFFFF)
        }
        panel.setPadding(dp(a, 14), dp(a, 20), dp(a, 14), dp(a, 12))

        // título com barra de destaque
        val head = LinearLayout(a)
        head.orientation = LinearLayout.HORIZONTAL
        head.gravity = Gravity.CENTER_VERTICAL
        head.setPadding(dp(a, 10), 0, dp(a, 10), dp(a, if (message == null) 12 else 6))
        val bar = View(a)
        bar.background = GradientDrawable().apply { cornerRadius = dp(a, 2).toFloat(); setColor(0xFF7CC4FF.toInt()) }
        head.addView(bar, LinearLayout.LayoutParams(dp(a, 4), dp(a, 22)).apply { rightMargin = dp(a, 12) })
        val t = TextView(a)
        t.text = titleText
        t.textSize = 22f
        t.typeface = Fonts.bold(a)
        t.setTextColor(0xFFF2F3F5.toInt())
        t.setSingleLine(true)
        t.ellipsize = TextUtils.TruncateAt.END
        head.addView(t, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        panel.addView(head)

        val list = LinearLayout(a)
        list.orientation = LinearLayout.VERTICAL
        if (message != null) {
            val m = TextView(a)
            m.text = message
            m.textSize = 15f
            m.typeface = Fonts.medium(a)
            m.setTextColor(0xFFC9CCD3.toInt())
            m.setLineSpacing(0f, 1.1f)
            m.setPadding(dp(a, 26), 0, dp(a, 16), dp(a, 14))
            list.addView(m)
        }
        entries.forEachIndexed { i, (label, action) ->
            val row = LinearLayout(a)
            row.orientation = LinearLayout.HORIZONTAL
            row.gravity = Gravity.CENTER_VERTICAL
            row.background = rowBg(a)
            row.isFocusable = true
            row.isClickable = true
            row.setPadding(dp(a, 18), dp(a, 12), dp(a, 18), dp(a, 12))

            val danger = label.startsWith("Sim, ")
            val sep = label.indexOf(": ")
            val left = TextView(a)
            left.text = if (sep > 0) label.substring(0, sep) else label
            left.textSize = 18f
            left.typeface = Fonts.semi(a)
            left.setTextColor(if (danger) 0xFFFF6B6B.toInt() else 0xFFF2F3F5.toInt())
            left.setSingleLine(true)
            left.ellipsize = TextUtils.TruncateAt.MIDDLE
            row.addView(left, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
            if (sep > 0) {
                val right = TextView(a)
                right.text = label.substring(sep + 2)
                right.textSize = 15f
                right.typeface = Fonts.medium(a)
                right.setTextColor(0xFF7CC4FF.toInt())
                right.setSingleLine(true)
                right.ellipsize = TextUtils.TruncateAt.END
                right.maxWidth = dp(a, 220)
                right.setPadding(dp(a, 14), 0, 0, 0)
                row.addView(right)
            }
            row.setOnFocusChangeListener { _, has -> if (has) onFocus?.invoke() }
            row.setOnClickListener {
                onPick?.invoke(i)
                d.setOnDismissListener(null)
                d.dismiss()
                action()
            }
            list.addView(row, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(a, 2) })
        }
        val scroll = ScrollView(a)
        scroll.isVerticalScrollBarEnabled = false
        scroll.addView(list)
        panel.addView(scroll, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))

        val foot = TextView(a)
        foot.text = "Ⓐ Selecionar     Ⓑ Voltar"
        foot.textSize = 12f
        foot.typeface = Fonts.medium(a)
        foot.setTextColor(0xFF6B6E77.toInt())
        foot.gravity = Gravity.CENTER
        foot.setPadding(0, dp(a, 8), 0, 0)
        panel.addView(foot)

        d.setContentView(panel)
        if (onDismiss != null) d.setOnDismissListener { onDismiss() }
        val dm = a.resources.displayMetrics
        d.window?.let { w ->
            w.setGravity(Gravity.CENTER)
            // altura: só o necessário, até 88% da tela
            panel.measure(
                View.MeasureSpec.makeMeasureSpec(minOf(dp(a, 480), (dm.widthPixels * 0.62f).toInt()), View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
            )
            val maxH = (dm.heightPixels * 0.88f).toInt()
            val hgt = if (panel.measuredHeight > maxH) maxH else ViewGroup.LayoutParams.WRAP_CONTENT
            w.setLayout(minOf(dp(a, 480), (dm.widthPixels * 0.62f).toInt()), hgt)
            if (Build.VERSION.SDK_INT >= 31) {
                w.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                w.attributes = w.attributes.apply { blurBehindRadius = dp(a, 20) }
            }
            // mesmo brilho do app (a janela em foco define o brilho da tela)
            w.attributes = w.attributes.apply { screenBrightness = a.window.attributes.screenBrightness }
            // mantém a tela cheia (sem barras) com o modal aberto
            @Suppress("DEPRECATION")
            w.decorView.systemUiVisibility = a.window.decorView.systemUiVisibility
        }
        d.show()
        val firstRow = if (message != null) 1 else 0
        list.getChildAt(firstRow + focus.coerceIn(0, (entries.size - 1).coerceAtLeast(0)))?.requestFocus()
        return d
    }
}
