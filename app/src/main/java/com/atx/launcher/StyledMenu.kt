package com.atx.launcher

import android.app.Activity
import android.app.Dialog
import android.graphics.Typeface
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Locale

/** Menu estilizado: painel escuro, item em foco destacado, valor à direita. */
object StyledMenu {

    private fun dp(a: Activity, v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), a.resources.displayMetrics).toInt()

    fun show(
        a: Activity,
        titleText: String,
        entries: List<Pair<String, () -> Unit>>,
        focus: Int = 0,
        onFocus: (() -> Unit)? = null,
        onPick: ((Int) -> Unit)? = null,
        onDismiss: (() -> Unit)? = null
    ): Dialog {
        val d = Dialog(a, R.style.XLMenu)
        val root = LinearLayout(a)
        root.orientation = LinearLayout.VERTICAL
        root.background = a.getDrawable(R.drawable.menu_bg)
        root.setPadding(dp(a, 10), dp(a, 18), dp(a, 10), dp(a, 12))

        val t = TextView(a)
        t.text = titleText.uppercase(Locale.getDefault())
        t.textSize = 12f
        t.letterSpacing = 0.14f
        t.typeface = Typeface.DEFAULT_BOLD
        t.setTextColor(0xFF8A8D96.toInt())
        t.setPadding(dp(a, 16), 0, dp(a, 16), dp(a, 12))
        root.addView(t)

        val list = LinearLayout(a)
        list.orientation = LinearLayout.VERTICAL
        entries.forEachIndexed { i, (label, action) ->
            val row = LinearLayout(a)
            row.orientation = LinearLayout.HORIZONTAL
            row.gravity = Gravity.CENTER_VERTICAL
            row.background = a.getDrawable(R.drawable.menu_item)
            row.isFocusable = true
            row.isClickable = true
            row.setPadding(dp(a, 16), dp(a, 13), dp(a, 16), dp(a, 13))

            val danger = label.startsWith("Sim, ")
            val sep = label.indexOf(": ")
            val left = TextView(a)
            left.text = if (sep > 0) label.substring(0, sep) else label
            left.textSize = 15f
            left.setTextColor(if (danger) 0xFFFF6B6B.toInt() else 0xFFF2F3F5.toInt())
            left.setSingleLine(true)
            left.ellipsize = TextUtils.TruncateAt.MIDDLE
            row.addView(left, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
            if (sep > 0) {
                val right = TextView(a)
                right.text = label.substring(sep + 2)
                right.textSize = 13f
                right.setTextColor(0xFF7CC4FF.toInt())
                right.setSingleLine(true)
                right.ellipsize = TextUtils.TruncateAt.END
                right.maxWidth = dp(a, 200)
                right.setPadding(dp(a, 12), 0, 0, 0)
                row.addView(right)
            }
            row.setOnFocusChangeListener { _, has -> if (has) onFocus?.invoke() }
            row.setOnClickListener {
                onPick?.invoke(i)
                d.setOnDismissListener(null)
                d.dismiss()
                action()
            }
            list.addView(row, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        }
        val scroll = ScrollView(a)
        scroll.isVerticalScrollBarEnabled = false
        scroll.addView(list)
        root.addView(scroll)

        d.setContentView(root)
        if (onDismiss != null) d.setOnDismissListener { onDismiss() }
        val dm = a.resources.displayMetrics
        d.window?.setLayout(minOf(dp(a, 440), (dm.widthPixels * 0.9f).toInt()), ViewGroup.LayoutParams.WRAP_CONTENT)
        d.show()
        list.getChildAt(focus.coerceIn(0, (entries.size - 1).coerceAtLeast(0)))?.requestFocus()
        return d
    }
}
