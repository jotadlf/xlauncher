package com.atx.launcher

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.min

/**
 * Controle virtual de PSP desenhado sobre o jogo.
 * Botões enviam códigos do RetroPad (× = B, ○ = A, □ = Y, △ = X).
 */
@SuppressLint("ViewConstructor")
class TouchPad(
    ctx: Context,
    private val onKey: (keyCode: Int, down: Boolean) -> Unit,
    private val onStick: (x: Float, y: Float) -> Unit,
    private val onMenu: () -> Unit,
    /** Rótulos dos botões de ação: topo, direita, baixo, esquerda. */
    labels: List<String> = listOf("△", "○", "×", "□")
) : View(ctx) {

    /** true = analógico no lado esquerdo; false = direcional. */
    var analog = false
        set(v) { field = v; releaseAll(); invalidate() }
    var onModeChanged: ((Boolean) -> Unit)? = null

    private class Btn(val key: Int, val label: String, var cx: Float = 0f, var cy: Float = 0f, var r: Float = 0f, val pill: Boolean = false)

    private val face = listOf(
        Btn(KeyEvent.KEYCODE_BUTTON_X, labels[0]),   // topo
        Btn(KeyEvent.KEYCODE_BUTTON_A, labels[1]),   // direita
        Btn(KeyEvent.KEYCODE_BUTTON_B, labels[2]),   // baixo
        Btn(KeyEvent.KEYCODE_BUTTON_Y, labels[3])    // esquerda
    )
    private val shoulderL = Btn(KeyEvent.KEYCODE_BUTTON_L1, "L", pill = true)
    private val shoulderR = Btn(KeyEvent.KEYCODE_BUTTON_R1, "R", pill = true)
    private val select = Btn(KeyEvent.KEYCODE_BUTTON_SELECT, "SELECT", pill = true)
    private val start = Btn(KeyEvent.KEYCODE_BUTTON_START, "START", pill = true)
    private val buttons = face + listOf(shoulderL, shoulderR, select, start)

    private val menuBtn = Btn(0, "☰")
    private val modeBtn = Btn(0, "")

    // lado esquerdo (direcional / analógico)
    private var padCx = 0f
    private var padCy = 0f
    private var padR = 0f

    // estado dos dedos
    private val pointerKeys = HashMap<Int, Set<Int>>()   // dedo -> teclas apertadas
    private var stickPointer = -1
    private var stickX = 0f
    private var stickY = 0f
    private val pressed = HashSet<Int>()

    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
        color = Color.WHITE
        setShadowLayer(4f, 0f, 1f, 0xCC000000.toInt())
    }
    /** contorno escuro por fora: mantém o botão visível em fundo claro */
    private val outline = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = 0x99000000.toInt() }

    // cores: miolo escuro translúcido + borda branca (aparece em fundo claro e escuro)
    private val cFill = 0x59000000
    private val cFillOn = 0xB37CC4FF.toInt()
    private val cStroke = 0xD9FFFFFF.toInt()
    private val cStrokeOn = 0xFFFFFFFF.toInt()

    init {
        isClickable = true
        setLayerType(LAYER_TYPE_SOFTWARE, null) // sombra do texto
        text.typeface = Fonts.bold(ctx)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        val u = min(w, h).toFloat()
        val br = u * 0.075f
        val fx = w - u * 0.24f
        val fy = h - u * 0.33f
        val off = br * 1.55f
        face[0].apply { cx = fx; cy = fy - off; r = br }
        face[1].apply { cx = fx + off; cy = fy; r = br }
        face[2].apply { cx = fx; cy = fy + off; r = br }
        face[3].apply { cx = fx - off; cy = fy; r = br }
        padCx = u * 0.24f
        padCy = h - u * 0.33f
        padR = u * 0.19f
        shoulderL.apply { cx = u * 0.20f; cy = u * 0.09f; r = br * 0.85f }
        shoulderR.apply { cx = w - u * 0.20f; cy = u * 0.09f; r = br * 0.85f }
        select.apply { cx = w / 2f - u * 0.17f; cy = h - u * 0.07f; r = br * 0.55f }
        start.apply { cx = w / 2f + u * 0.17f; cy = h - u * 0.07f; r = br * 0.55f }
        menuBtn.apply { cx = w / 2f; cy = u * 0.08f; r = br * 0.6f }
        modeBtn.apply { cx = padCx + padR * 1.15f; cy = padCy + padR * 1.05f; r = br * 0.45f }
        text.textSize = br * 0.9f
        stroke.strokeWidth = u * 0.005f
        outline.strokeWidth = u * 0.004f
    }

    // ------------------------------------------------------------------ desenho

    private fun pillRect(b: Btn): RectF {
        val w = if (b.label.length > 2) b.r * 3.4f else b.r * 2.6f
        return RectF(b.cx - w / 2, b.cy - b.r * 0.8f, b.cx + w / 2, b.cy + b.r * 0.8f)
    }

    private fun drawBtn(c: Canvas, b: Btn, on: Boolean) {
        fill.color = if (on) cFillOn else cFill
        stroke.color = if (on) cStrokeOn else cStroke
        if (b.pill) {
            val rr = pillRect(b)
            val o = RectF(rr).apply { inset(-stroke.strokeWidth, -stroke.strokeWidth) }
            c.drawRoundRect(rr, rr.height() / 2, rr.height() / 2, fill)
            c.drawRoundRect(o, o.height() / 2, o.height() / 2, outline)
            c.drawRoundRect(rr, rr.height() / 2, rr.height() / 2, stroke)
            val old = text.textSize
            if (b.label.length > 2) text.textSize = old * 0.5f
            c.drawText(b.label, b.cx, b.cy - (text.descent() + text.ascent()) / 2, text)
            text.textSize = old
        } else {
            c.drawCircle(b.cx, b.cy, b.r, fill)
            c.drawCircle(b.cx, b.cy, b.r + stroke.strokeWidth, outline)
            c.drawCircle(b.cx, b.cy, b.r, stroke)
            c.drawText(b.label, b.cx, b.cy - (text.descent() + text.ascent()) / 2, text)
        }
    }

    override fun onDraw(c: Canvas) {
        for (b in buttons) drawBtn(c, b, b.key in pressed)
        // menu
        fill.color = cFill
        stroke.color = cStroke
        c.drawCircle(menuBtn.cx, menuBtn.cy, menuBtn.r, fill)
        c.drawCircle(menuBtn.cx, menuBtn.cy, menuBtn.r, stroke)
        c.drawText(menuBtn.label, menuBtn.cx, menuBtn.cy - (text.descent() + text.ascent()) / 2, text)
        // alternar direcional / analógico
        c.drawCircle(modeBtn.cx, modeBtn.cy, modeBtn.r, fill)
        c.drawCircle(modeBtn.cx, modeBtn.cy, modeBtn.r, stroke)
        val old = text.textSize
        text.textSize = old * 0.55f
        c.drawText(if (analog) "✚" else "◎", modeBtn.cx, modeBtn.cy - (text.descent() + text.ascent()) / 2, text)
        text.textSize = old

        if (analog) {
            fill.color = 0x40000000
            stroke.color = cStroke
            c.drawCircle(padCx, padCy, padR, fill)
            c.drawCircle(padCx, padCy, padR + stroke.strokeWidth, outline)
            c.drawCircle(padCx, padCy, padR, stroke)
            val kx = padCx + stickX * padR * 0.6f
            val ky = padCy + stickY * padR * 0.6f
            fill.color = if (stickPointer >= 0) cFillOn else 0x99000000.toInt()
            c.drawCircle(kx, ky, padR * 0.42f, fill)
            c.drawCircle(kx, ky, padR * 0.42f + stroke.strokeWidth, outline)
            c.drawCircle(kx, ky, padR * 0.42f, stroke)
        } else {
            val arm = padR * 0.36f
            val dirs = listOf(
                Triple(KeyEvent.KEYCODE_DPAD_UP, 0f, -1f), Triple(KeyEvent.KEYCODE_DPAD_DOWN, 0f, 1f),
                Triple(KeyEvent.KEYCODE_DPAD_LEFT, -1f, 0f), Triple(KeyEvent.KEYCODE_DPAD_RIGHT, 1f, 0f)
            )
            for ((k, dx, dy) in dirs) {
                val on = k in pressed
                fill.color = if (on) cFillOn else cFill
                stroke.color = if (on) cStrokeOn else cStroke
                val cx = padCx + dx * padR * 0.62f
                val cy = padCy + dy * padR * 0.62f
                val rr = RectF(cx - arm, cy - arm, cx + arm, cy + arm)
                val o = RectF(rr).apply { inset(-stroke.strokeWidth, -stroke.strokeWidth) }
                c.drawRoundRect(rr, arm * 0.35f, arm * 0.35f, fill)
                c.drawRoundRect(o, arm * 0.4f, arm * 0.4f, outline)
                c.drawRoundRect(rr, arm * 0.35f, arm * 0.35f, stroke)
            }
        }
    }

    // ------------------------------------------------------------------ toque

    private fun hit(b: Btn, x: Float, y: Float): Boolean =
        if (b.pill) pillRect(b).apply { inset(-b.r * 0.3f, -b.r * 0.3f) }.contains(x, y)
        else hypot(x - b.cx, y - b.cy) <= b.r * 1.25f

    /** Teclas sob um ponto (direcional aceita diagonais). */
    private fun keysAt(x: Float, y: Float): Set<Int> {
        for (b in buttons) if (hit(b, x, y)) return setOf(b.key)
        if (!analog) {
            val dx = x - padCx
            val dy = y - padCy
            val dist = hypot(dx, dy)
            if (dist <= padR * 1.35f && dist > padR * 0.12f) {
                val ang = Math.toDegrees(atan2(dy.toDouble(), dx.toDouble()))  // 0 = direita, 90 = baixo
                val out = HashSet<Int>()
                if (ang > -67.5 && ang < 67.5) out.add(KeyEvent.KEYCODE_DPAD_RIGHT)
                if (ang > 22.5 && ang < 157.5) out.add(KeyEvent.KEYCODE_DPAD_DOWN)
                if (ang > 112.5 || ang < -112.5) out.add(KeyEvent.KEYCODE_DPAD_LEFT)
                if (ang > -157.5 && ang < -22.5) out.add(KeyEvent.KEYCODE_DPAD_UP)
                return out
            }
        }
        return emptySet()
    }

    private fun inStick(x: Float, y: Float) = analog && hypot(x - padCx, y - padCy) <= padR * 1.4f

    private fun updateStick(x: Float, y: Float) {
        var dx = (x - padCx) / (padR * 0.8f)
        var dy = (y - padCy) / (padR * 0.8f)
        val m = hypot(dx, dy)
        if (m > 1f) { dx /= m; dy /= m }
        stickX = dx
        stickY = dy
        onStick(dx, dy)
    }

    private fun sync() {
        val now = HashSet<Int>()
        for (s in pointerKeys.values) now.addAll(s)
        for (k in now) if (k !in pressed) {
            onKey(k, true)
            performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
        }
        for (k in pressed) if (k !in now) onKey(k, false)
        pressed.clear()
        pressed.addAll(now)
        invalidate()
    }

    fun releaseAll() {
        pointerKeys.clear()
        if (stickPointer >= 0) { stickPointer = -1; stickX = 0f; stickY = 0f; onStick(0f, 0f) }
        sync()
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                val i = e.actionIndex
                val id = e.getPointerId(i)
                val x = e.getX(i)
                val y = e.getY(i)
                when {
                    hypot(x - menuBtn.cx, y - menuBtn.cy) <= menuBtn.r * 1.6f -> { releaseAll(); onMenu(); return true }
                    hypot(x - modeBtn.cx, y - modeBtn.cy) <= modeBtn.r * 1.6f -> {
                        analog = !analog
                        onModeChanged?.invoke(analog)
                        return true
                    }
                    stickPointer < 0 && inStick(x, y) -> { stickPointer = id; updateStick(x, y); invalidate() }
                    else -> { pointerKeys[id] = keysAt(x, y); sync() }
                }
            }
            MotionEvent.ACTION_MOVE -> {
                var changed = false
                for (i in 0 until e.pointerCount) {
                    val id = e.getPointerId(i)
                    val x = e.getX(i)
                    val y = e.getY(i)
                    if (id == stickPointer) { updateStick(x, y); invalidate(); continue }
                    if (!pointerKeys.containsKey(id)) continue
                    val k = keysAt(x, y)
                    if (k != pointerKeys[id]) { pointerKeys[id] = k; changed = true }
                }
                if (changed) sync()
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_CANCEL -> {
                if (e.actionMasked == MotionEvent.ACTION_CANCEL) { releaseAll(); return true }
                val id = e.getPointerId(e.actionIndex)
                if (id == stickPointer) {
                    stickPointer = -1; stickX = 0f; stickY = 0f; onStick(0f, 0f); invalidate()
                } else if (pointerKeys.remove(id) != null) sync()
            }
        }
        return true
    }

    @Suppress("unused")
    private fun near(a: Float, b: Float) = abs(a - b) < 0.001f
}
