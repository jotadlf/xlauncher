package com.atx.launcher.salto

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.view.Choreographer
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import com.atx.launcher.Fonts
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Salto Neon — jogo de plataforma original.
 * Unidades do mundo em blocos (tiles); a tela mostra 14 blocos de altura.
 */
@SuppressLint("ViewConstructor")
class SaltoView(ctx: Context, private val events: Events) : View(ctx), Choreographer.FrameCallback {

    interface Events {
        fun sound(name: String)
        fun levelWon(level: Int, timeMs: Long, gems: Int, totalGems: Int)
        fun pauseRequested()
    }

    // ------------------------------------------------------------------ entrada

    var left = false
    var right = false
    var run = false
    private var jumpHeld = false
    private var jumpBuffer = 0f

    fun jump(down: Boolean) {
        if (down && !jumpHeld) jumpBuffer = 0.12f
        jumpHeld = down
    }

    fun releaseAll() {
        left = false; right = false; run = false; jumpHeld = false
        touchKeys.clear()
    }

    var showTouch = true
        set(v) { field = v; invalidate() }
    var paused = false
        set(v) { field = v; if (v) releaseAll() }

    // ------------------------------------------------------------------ mundo

    private class Body(var x: Float, var y: Float, val w: Float, val h: Float) {
        var vx = 0f; var vy = 0f
        var onGround = false
        var hitWall = false
    }

    private class Enemy(val spiky: Boolean, val b: Body) {
        var dir = -1f
        var dead = 0f          // > 0: animação de esmagado
        var gone = false
        var active = false
    }

    private class Pickup(val heart: Boolean, val x: Float, val y: Float) { var taken = false }
    private class Particle(var x: Float, var y: Float, var vx: Float, var vy: Float, var life: Float, val color: Int, val size: Float, val gravity: Boolean = true)
    private class Popup(var x: Float, var y: Float, var t: Float)

    private var level = 0
    private var tiles: Array<CharArray> = arrayOf()
    private var mapW = 0
    private val mapH = 14
    private val player = Body(0f, 0f, 0.72f, 0.92f)
    private var facing = 1f
    private var coyote = 0f
    private var invuln = 0f
    private var hearts = 3
    private var gems = 0
    private var totalGems = 0
    private val enemies = ArrayList<Enemy>()
    private val pickups = ArrayList<Pickup>()
    private val particles = ArrayList<Particle>()
    private val popups = ArrayList<Popup>()
    private var goalX = 0f
    private var goalY = 0f
    private var camX = 0f
    private var elapsed = 0f
    private var animT = 0f
    private var walkPhase = 0f

    private enum class State { PLAY, DEAD, WIN }
    private var state = State.PLAY
    private var stateT = 0f
    private var started = false

    private val stars = FloatArray(160)

    fun load(lv: Int) {
        level = lv.coerceIn(0, Levels.maps.size - 1)
        val rows = Levels.maps[level]
        mapW = rows.maxOf { it.length }
        tiles = Array(mapH) { y -> CharArray(mapW) { x -> rows.getOrNull(y)?.getOrNull(x) ?: ' ' } }
        enemies.clear(); pickups.clear(); particles.clear(); popups.clear()
        totalGems = 0
        for (y in 0 until mapH) for (x in 0 until mapW) {
            when (tiles[y][x]) {
                'P' -> { player.x = x + 0.14f; player.y = y + 1 - player.h; tiles[y][x] = ' ' }
                'e', 's' -> {
                    val spiky = tiles[y][x] == 's'
                    val b = if (spiky) Body(x + 0.1f, y + 0.2f, 0.8f, 0.8f) else Body(x + 0.08f, y + 0.3f, 0.84f, 0.7f)
                    enemies.add(Enemy(spiky, b)); tiles[y][x] = ' '
                }
                'o' -> { pickups.add(Pickup(false, x + 0.5f, y + 0.5f)); totalGems++; tiles[y][x] = ' ' }
                'h' -> { pickups.add(Pickup(true, x + 0.5f, y + 0.5f)); tiles[y][x] = ' ' }
                '*' -> totalGems++
                'F' -> { goalX = x.toFloat(); goalY = y.toFloat(); tiles[y][x] = ' ' }
            }
        }
        player.vx = 0f; player.vy = 0f; player.onGround = false
        facing = 1f; coyote = 0f; invuln = 0f; hearts = 3; gems = 0
        elapsed = 0f; state = State.PLAY; stateT = 0f; jumpBuffer = 0f
        val r = java.util.Random(level * 31L + 7)
        for (i in stars.indices) stars[i] = r.nextFloat()
        camX = 0f
        releaseAll()
        invalidate()
    }

    fun currentLevel() = level

    // ------------------------------------------------------------------ laço

    private var lastNanos = 0L

    private var looping = false

    /** Liga o laço de quadros (chamar no onResume da tela). */
    fun startLoop() {
        if (looping) return
        looping = true
        lastNanos = 0L
        Choreographer.getInstance().postFrameCallback(this)
    }

    /** Desliga o laço (onPause): não gasta bateria em segundo plano. */
    fun stopLoop() {
        looping = false
        Choreographer.getInstance().removeFrameCallback(this)
    }

    override fun onDetachedFromWindow() {
        stopLoop()
        super.onDetachedFromWindow()
    }

    override fun doFrame(frameTimeNanos: Long) {
        if (!looping) return
        val dt = if (lastNanos == 0L) 1f / 60f else ((frameTimeNanos - lastNanos) / 1e9f).coerceIn(0f, 1f / 30f)
        lastNanos = frameTimeNanos
        if (!paused && started) {
            // dois passos por quadro: colisão estável
            update(dt / 2f); update(dt / 2f)
        }
        if (!paused) invalidate()
        Choreographer.getInstance().postFrameCallback(this)
    }

    fun start() { started = true }

    // ------------------------------------------------------------------ física

    private fun at(x: Int, y: Int): Char = when {
        x < 0 || x >= mapW -> '#'
        y < 0 || y >= mapH -> ' '
        else -> tiles[y][x]
    }

    private fun solid(c: Char) = c == '#' || c == '=' || c == '*' || c == 'u'

    private val G = 38f
    private val EPS = 0.001f

    /** Move no eixo X e resolve colisão com blocos. */
    private fun moveX(b: Body, dt: Float) {
        b.hitWall = false
        b.x += b.vx * dt
        val top = floor(b.y).toInt()
        val bottom = floor(b.y + b.h - EPS).toInt()
        if (b.vx > 0) {
            val cx = floor(b.x + b.w - EPS).toInt()
            for (ty in top..bottom) if (solid(at(cx, ty))) { b.x = cx - b.w; b.vx = 0f; b.hitWall = true; break }
        } else if (b.vx < 0) {
            val cx = floor(b.x).toInt()
            for (ty in top..bottom) if (solid(at(cx, ty))) { b.x = cx + 1f; b.vx = 0f; b.hitWall = true; break }
        }
    }

    /** Move no eixo Y; devolve a coluna do bloco atingido com a cabeça (ou -1). */
    private fun moveY(b: Body, dt: Float): Int {
        b.onGround = false
        b.y += b.vy * dt
        val l = floor(b.x).toInt()
        val r = floor(b.x + b.w - EPS).toInt()
        if (b.vy > 0) {
            val cy = floor(b.y + b.h - EPS).toInt()
            for (tx in l..r) if (solid(at(tx, cy))) { b.y = cy - b.h; b.vy = 0f; b.onGround = true; return -1 }
        } else if (b.vy < 0) {
            val cy = floor(b.y).toInt()
            // prioriza o bloco sob o centro da cabeça
            val center = floor(b.x + b.w / 2).toInt()
            val order = if (center in l..r) listOf(center) + (l..r).filter { it != center } else (l..r).toList()
            for (tx in order) if (solid(at(tx, cy))) { b.y = cy + 1f; b.vy = 0f; return tx }
        }
        return -1
    }

    private fun overlap(a: Body, b: Body) =
        a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

    private fun update(dt: Float) {
        animT += dt
        updateParticles(dt)
        when (state) {
            State.DEAD -> {
                stateT += dt
                player.vy += G * dt; player.y += player.vy * dt
                if (stateT > 1.4f) load(level).also { started = true }
                return
            }
            State.WIN -> {
                stateT += dt
                player.vx *= 0.9f
                if (stateT > 1.2f && stateT - dt <= 1.2f) events.levelWon(level, (elapsed * 1000).toLong(), gems, totalGems)
                return
            }
            State.PLAY -> elapsed += dt
        }
        updatePlayer(dt)
        updateEnemies(dt)
        updatePickups()
        updateCamera()
        if (invuln > 0) invuln -= dt
        // portal de chegada (1 bloco de largura, 2 de altura)
        if (player.x + player.w > goalX + 0.2f && player.x < goalX + 0.8f && player.y + player.h > goalY - 1f && player.y < goalY + 1f) {
            state = State.WIN; stateT = 0f
            events.sound("win")
            burst(goalX + 0.5f, goalY, 0xFFFF5CC8.toInt(), 30)
        }
        if (player.y > mapH + 1) die()
    }

    private fun updatePlayer(dt: Float) {
        val p = player
        val dir = (if (right) 1f else 0f) - (if (left) 1f else 0f)
        val maxV = if (run) 9.5f else 6.2f
        val accel = if (p.onGround) 48f else 30f
        if (dir != 0f) {
            facing = dir
            p.vx += dir * accel * dt
            if (abs(p.vx) > maxV) p.vx = if (p.onGround) p.vx - (p.vx - dir * maxV) * min(1f, 10f * dt) else dir * max(abs(p.vx) - 4f * dt, maxV)
        } else {
            val f = (if (p.onGround) 42f else 8f) * dt
            p.vx = if (abs(p.vx) <= f) 0f else p.vx - f * Math.signum(p.vx)
        }
        if (p.onGround) coyote = 0.1f else coyote -= dt
        if (jumpBuffer > 0) jumpBuffer -= dt
        if (jumpBuffer > 0 && coyote > 0) {
            p.vy = if (abs(p.vx) > 8f) -16.4f else -15.6f
            jumpBuffer = 0f; coyote = 0f
            events.sound("jump")
        }
        if (!jumpHeld && p.vy < -6f) p.vy = -6f
        p.vy = min(p.vy + G * dt, 20f)
        val prevBottom = p.y + p.h
        moveX(p, dt)
        val head = moveY(p, dt)
        if (head >= 0) bump(head, floor(p.y - 1).toInt())
        if (p.onGround && abs(p.vx) > 0.5f) walkPhase += abs(p.vx) * dt * 2.2f
        // espinhos no chão
        val l = floor(p.x).toInt(); val r = floor(p.x + p.w - EPS).toInt()
        val b = floor(p.y + p.h - EPS).toInt()
        for (tx in l..r) if (at(tx, b) == '^' && p.y + p.h > b + 0.45f) { hurt(tx + 0.5f); break }
        lastPrevBottom = prevBottom
    }

    private var lastPrevBottom = 0f

    /** Cabeçada num bloco: prêmio vira gema, tijolo quebra. */
    private fun bump(tx: Int, ty: Int) {
        when (at(tx, ty)) {
            '*' -> {
                tiles[ty][tx] = 'u'
                gems++
                popups.add(Popup(tx + 0.5f, ty - 0.2f, 0f))
                events.sound("gem")
                burst(tx + 0.5f, ty.toFloat(), 0xFF5AF0DC.toInt(), 10)
            }
            '=' -> {
                tiles[ty][tx] = ' '
                events.sound("break")
                for (i in 0 until 8) particles.add(Particle(tx + 0.5f, ty + 0.5f, (Math.random().toFloat() - 0.5f) * 8f, -Math.random().toFloat() * 10f - 4f, 1.2f, 0xFFFF5CC8.toInt(), 0.18f))
                // inimigo em cima do tijolo é derrubado
                for (e in enemies) if (!e.gone && e.dead == 0f && abs(e.b.x + e.b.w / 2 - (tx + 0.5f)) < 0.9f && abs(e.b.y + e.b.h - ty) < 0.2f) kill(e)
            }
            else -> events.sound("bump")
        }
    }

    private fun updateEnemies(dt: Float) {
        val viewTiles = if (ts > 0) width / ts else 20f
        for (e in enemies) {
            if (e.gone) continue
            if (e.dead > 0f) { e.dead += dt; if (e.dead > 0.5f) e.gone = true; continue }
            if (!e.active) { if (e.b.x < camX + viewTiles + 3f) e.active = true else continue }
            val b = e.b
            b.vx = e.dir * (if (e.spiky) 1.4f else 1.9f)
            b.vy = min(b.vy + G * dt, 20f)
            moveX(b, dt)
            if (b.hitWall) e.dir = -e.dir
            moveY(b, dt)
            // vira na beirada
            if (b.onGround) {
                val aheadX = if (e.dir > 0) floor(b.x + b.w + 0.05f).toInt() else floor(b.x - 0.05f).toInt()
                val below = floor(b.y + b.h + 0.05f).toInt()
                if (!solid(at(aheadX, below))) e.dir = -e.dir
            }
            if (b.y > mapH + 2) { e.gone = true; continue }
            if (state != State.PLAY) continue
            if (overlap(player, b)) {
                val stomp = !e.spiky && player.vy > 0f && lastPrevBottom <= b.y + 0.35f
                if (stomp) {
                    kill(e)
                    player.vy = if (jumpHeld) -14f else -9f
                    events.sound("stomp")
                } else hurt(b.x + b.w / 2)
            }
        }
    }

    private fun kill(e: Enemy) {
        e.dead = 0.001f
        burst(e.b.x + e.b.w / 2, e.b.y + e.b.h / 2, if (e.spiky) 0xFFFF5C7A.toInt() else 0xFF7CFF6B.toInt(), 12)
    }

    private fun updatePickups() {
        val cx = player.x + player.w / 2
        val cy = player.y + player.h / 2
        for (pk in pickups) {
            if (pk.taken) continue
            if (abs(pk.x - cx) < 0.75f && abs(pk.y - cy) < 0.85f) {
                pk.taken = true
                if (pk.heart) { hearts = min(5, hearts + 1); events.sound("power"); burst(pk.x, pk.y, 0xFFFF5C7A.toInt(), 12) }
                else { gems++; events.sound("gem"); burst(pk.x, pk.y, 0xFF5AF0DC.toInt(), 6) }
            }
        }
    }

    private fun hurt(fromX: Float) {
        if (invuln > 0 || state != State.PLAY) return
        hearts--
        events.sound("hurt")
        performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        if (hearts <= 0) { die(); return }
        invuln = 1.5f
        player.vy = -9f
        player.vx = if (player.x + player.w / 2 < fromX) -6f else 6f
    }

    private fun die() {
        if (state == State.DEAD) return
        hearts = 0
        state = State.DEAD; stateT = 0f
        player.vy = -12f
        events.sound("hurt")
    }

    private fun updateCamera() {
        if (ts <= 0) return
        val viewTiles = width / ts
        val target = player.x - viewTiles * 0.4f
        camX += (target - camX) * 0.18f
        camX = camX.coerceIn(0f, max(0f, mapW - viewTiles))
    }

    private fun burst(x: Float, y: Float, color: Int, n: Int) {
        for (i in 0 until n) {
            val a = Math.random() * Math.PI * 2
            val s = 2f + Math.random().toFloat() * 5f
            particles.add(Particle(x, y, (Math.cos(a) * s).toFloat(), (Math.sin(a) * s).toFloat() - 2f, 0.6f, color, 0.1f, false))
        }
    }

    private fun updateParticles(dt: Float) {
        val it = particles.iterator()
        while (it.hasNext()) {
            val p = it.next()
            p.life -= dt
            if (p.life <= 0) { it.remove(); continue }
            if (p.gravity) p.vy += G * 0.6f * dt else { p.vx *= 0.96f; p.vy *= 0.96f }
            p.x += p.vx * dt; p.y += p.vy * dt
        }
        val pi = popups.iterator()
        while (pi.hasNext()) { val p = pi.next(); p.t += dt; p.y -= 2.5f * dt; if (p.t > 0.6f) pi.remove() }
    }

    // ------------------------------------------------------------------ desenho

    private var ts = 0f   // pixels por bloco
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    private var sky: LinearGradient? = null
    private val rect = RectF()
    private val path = Path()

    init {
        text.typeface = Fonts.bold(ctx)
        isClickable = true
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        ts = h / mapH.toFloat()
        sky = LinearGradient(0f, 0f, 0f, h.toFloat(), intArrayOf(0xFF0B0B1A.toInt(), 0xFF1A1033.toInt(), 0xFF2A1440.toInt()), null, Shader.TileMode.CLAMP)
        layoutTouch(w, h)
    }

    private fun sx(x: Float) = (x - camX) * ts
    private fun sy(y: Float) = y * ts

    override fun onDraw(c: Canvas) {
        if (ts <= 0f) return
        drawBackground(c)
        drawTiles(c)
        drawGoal(c)
        drawPickups(c)
        drawEnemies(c)
        drawPlayer(c)
        drawParticles(c)
        drawHud(c)
        if (showTouch) drawTouch(c)
        when (state) {
            State.DEAD -> banner(c, "Ops!", 0xFFFF5C7A.toInt())
            State.WIN -> banner(c, "Fase concluída!", 0xFF7CC4FF.toInt())
            else -> if (!started) banner(c, Levels.names[level], 0xFF7CC4FF.toInt())
        }
    }

    private fun drawBackground(c: Canvas) {
        fill.shader = sky
        c.drawRect(0f, 0f, width.toFloat(), height.toFloat(), fill)
        fill.shader = null
        // estrelas (paralaxe lenta)
        fill.color = 0xCCC8D2FF.toInt()
        for (i in 0 until stars.size / 2) {
            val px = ((stars[i * 2] * width * 2 - camX * ts * 0.05f) % (width * 2f) + width * 2f) % (width * 2f) - width * 0.5f
            val py = stars[i * 2 + 1] * height * 0.6f
            val tw = 0.6f + 0.4f * sin(animT * 2f + i)
            c.drawCircle(px, py, ts * 0.04f * tw + 1f, fill)
        }
        // morros em duas camadas
        hills(c, 0.15f, height * 0.58f, height * 0.16f, 0xFF22163F.toInt(), 5.3f)
        hills(c, 0.35f, height * 0.70f, height * 0.12f, 0xFF181E3C.toInt(), 3.1f)
    }

    private fun hills(c: Canvas, speed: Float, base: Float, amp: Float, color: Int, freq: Float) {
        path.reset()
        path.moveTo(0f, height.toFloat())
        val off = camX * ts * speed
        var x = 0f
        while (x <= width + 20) {
            val wx = (x + off) / width
            val y = base - amp * (0.5f + 0.5f * sin(wx * freq) * 0.7f + 0.3f * sin(wx * freq * 2.7f))
            path.lineTo(x, y)
            x += 20f
        }
        path.lineTo(width.toFloat(), height.toFloat())
        path.close()
        fill.color = color
        c.drawPath(path, fill)
    }

    private fun drawTiles(c: Canvas) {
        val x0 = max(0, floor(camX).toInt() - 1)
        val x1 = min(mapW - 1, floor(camX + width / ts).toInt() + 1)
        stroke.strokeWidth = ts * 0.06f
        for (y in 0 until mapH) for (x in x0..x1) {
            val t = tiles[y][x]
            if (t == ' ') continue
            val l = sx(x.toFloat()); val tp = sy(y.toFloat())
            rect.set(l, tp, l + ts, tp + ts)
            when (t) {
                '#' -> {
                    fill.color = 0xFF1E2A44.toInt(); c.drawRect(rect, fill)
                    stroke.color = 0x33FFFFFF; stroke.strokeWidth = ts * 0.03f
                    c.drawRect(rect, stroke)
                    if (at(x, y - 1) == ' ' || at(x, y - 1) == '^') {
                        fill.color = 0xFF7CC4FF.toInt()
                        c.drawRect(l, tp, l + ts, tp + ts * 0.12f, fill)
                    }
                }
                '=' -> {
                    fill.color = 0xFF3B2A5A.toInt(); c.drawRect(rect, fill)
                    stroke.color = 0xFFFF5CC8.toInt(); stroke.strokeWidth = ts * 0.05f
                    c.drawRect(rect, stroke)
                    c.drawLine(l, tp + ts / 2, l + ts, tp + ts / 2, stroke)
                    c.drawLine(l + ts / 2, tp, l + ts / 2, tp + ts / 2, stroke)
                }
                '*' -> {
                    val pulse = 0.85f + 0.15f * sin(animT * 5f + x)
                    fill.color = 0xFFFFC857.toInt()
                    rect.inset(ts * 0.03f, ts * 0.03f)
                    c.drawRoundRect(rect, ts * 0.15f, ts * 0.15f, fill)
                    fill.color = Color.WHITE
                    star(c, l + ts / 2, tp + ts / 2, ts * 0.3f * pulse)
                }
                'u' -> {
                    fill.color = 0xFF3A3D4C.toInt()
                    rect.inset(ts * 0.03f, ts * 0.03f)
                    c.drawRoundRect(rect, ts * 0.15f, ts * 0.15f, fill)
                }
                '^' -> {
                    fill.color = 0xFFFF5C7A.toInt()
                    path.reset()
                    for (k in 0 until 3) {
                        val bx = l + k * ts / 3
                        path.moveTo(bx, tp + ts); path.lineTo(bx + ts / 6, tp + ts * 0.45f); path.lineTo(bx + ts / 3, tp + ts); path.close()
                    }
                    c.drawPath(path, fill)
                }
            }
        }
    }

    private fun star(c: Canvas, cx: Float, cy: Float, r: Float) {
        path.reset()
        for (i in 0 until 8) {
            val rr = if (i % 2 == 0) r else r * 0.38f
            val a = -Math.PI / 2 + i * Math.PI / 4
            val px = cx + (rr * Math.cos(a)).toFloat(); val py = cy + (rr * Math.sin(a)).toFloat()
            if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
        }
        path.close()
        c.drawPath(path, fill)
    }

    private fun gem(c: Canvas, cx: Float, cy: Float, r: Float) {
        path.reset()
        path.moveTo(cx, cy - r); path.lineTo(cx + r * 0.75f, cy); path.lineTo(cx, cy + r); path.lineTo(cx - r * 0.75f, cy); path.close()
        fill.color = 0xFF5AF0DC.toInt(); c.drawPath(path, fill)
        stroke.color = 0xFFDCFFFA.toInt(); stroke.strokeWidth = ts * 0.04f; c.drawPath(path, stroke)
    }

    private fun heart(c: Canvas, cx: Float, cy: Float, r: Float, color: Int) {
        fill.color = color
        c.drawCircle(cx - r * 0.5f, cy - r * 0.2f, r * 0.55f, fill)
        c.drawCircle(cx + r * 0.5f, cy - r * 0.2f, r * 0.55f, fill)
        path.reset(); path.moveTo(cx - r * 1.02f, cy); path.lineTo(cx + r * 1.02f, cy); path.lineTo(cx, cy + r * 1.1f); path.close()
        c.drawPath(path, fill)
    }

    private fun drawPickups(c: Canvas) {
        for (pk in pickups) {
            if (pk.taken) continue
            val bob = sin(animT * 3f + pk.x) * ts * 0.08f
            if (pk.heart) heart(c, sx(pk.x), sy(pk.y) + bob, ts * 0.3f, 0xFFFF5C7A.toInt())
            else gem(c, sx(pk.x), sy(pk.y) + bob, ts * 0.3f)
        }
        for (p in popups) gem(c, sx(p.x), sy(p.y), ts * 0.28f)
    }

    private fun drawGoal(c: Canvas) {
        val cx = sx(goalX + 0.5f); val cy = sy(goalY)
        val r = ts * 0.9f
        stroke.strokeWidth = ts * 0.12f
        for (i in 0 until 3) {
            val rr = r * (1f - i * 0.22f) * (0.95f + 0.05f * sin(animT * 4f + i))
            stroke.color = if (i % 2 == 0) 0xFFFF5CC8.toInt() else 0xFF7CC4FF.toInt()
            rect.set(cx - rr * 0.6f, cy - rr, cx + rr * 0.6f, cy + rr)
            c.drawOval(rect, stroke)
        }
    }

    private fun drawEnemies(c: Canvas) {
        for (e in enemies) {
            if (e.gone) continue
            val b = e.b
            val l = sx(b.x); val t = sy(b.y); val w = b.w * ts; val h = b.h * ts
            if (e.spiky) {
                val cx = l + w / 2; val cy = t + h / 2; val r = w * 0.38f
                fill.color = 0xFFFF5C7A.toInt()
                path.reset()
                val n = 10
                for (i in 0 until n * 2) {
                    val rr = if (i % 2 == 0) r * 1.35f else r
                    val a = animT * 2f * e.dir + i * Math.PI / n
                    val px = cx + (rr * Math.cos(a)).toFloat(); val py = cy + (rr * Math.sin(a)).toFloat()
                    if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
                }
                path.close(); c.drawPath(path, fill)
                fill.color = Color.WHITE
                c.drawCircle(cx - r * 0.35f + e.dir * r * 0.15f, cy - r * 0.1f, r * 0.22f, fill)
                c.drawCircle(cx + r * 0.35f + e.dir * r * 0.15f, cy - r * 0.1f, r * 0.22f, fill)
            } else {
                val squash = if (e.dead > 0f) 0.35f else 1f + 0.06f * sin(animT * 10f + b.x)
                val hh = h * squash
                val top = t + (h - hh)
                fill.color = 0xFF7CFF6B.toInt()
                rect.set(l, top, l + w, t + h)
                c.drawRoundRect(rect, w * 0.45f, w * 0.45f, fill)
                c.drawRect(l, top + hh * 0.5f, l + w, t + h, fill)
                if (e.dead == 0f) {
                    fill.color = Color.WHITE
                    val ex = l + w / 2 + e.dir * w * 0.12f
                    c.drawCircle(ex - w * 0.17f, top + hh * 0.38f, w * 0.1f, fill)
                    c.drawCircle(ex + w * 0.17f, top + hh * 0.38f, w * 0.1f, fill)
                    fill.color = 0xFF14141E.toInt()
                    c.drawCircle(ex - w * 0.17f + e.dir * w * 0.03f, top + hh * 0.4f, w * 0.05f, fill)
                    c.drawCircle(ex + w * 0.17f + e.dir * w * 0.03f, top + hh * 0.4f, w * 0.05f, fill)
                }
            }
        }
    }

    private fun drawPlayer(c: Canvas) {
        if (invuln > 0 && ((invuln * 12).toInt() % 2 == 0) && state == State.PLAY) return
        val p = player
        val l = sx(p.x); val t = sy(p.y); val w = p.w * ts; val h = p.h * ts
        val legH = h * 0.2f
        val bodyB = t + h - legH
        // pernas
        fill.color = 0xFF7CC4FF.toInt()
        val swing = if (p.onGround && abs(p.vx) > 0.5f) sin(walkPhase * 3f) * legH * 0.6f else 0f
        val air = if (!p.onGround) -legH * 0.3f else 0f
        rect.set(l + w * 0.12f, bodyB - legH * 0.2f + swing.coerceAtMost(0f) + air, l + w * 0.4f, t + h + swing.coerceAtMost(0f) + air)
        c.drawRoundRect(rect, w * 0.1f, w * 0.1f, fill)
        rect.set(l + w * 0.6f, bodyB - legH * 0.2f - swing.coerceAtLeast(0f), l + w * 0.88f, t + h - swing.coerceAtLeast(0f))
        c.drawRoundRect(rect, w * 0.1f, w * 0.1f, fill)
        // corpo
        rect.set(l, t + h * 0.12f, l + w, bodyB)
        fill.color = 0xFFECF1FF.toInt()
        c.drawRoundRect(rect, w * 0.3f, w * 0.3f, fill)
        stroke.color = 0xFF7CC4FF.toInt(); stroke.strokeWidth = ts * 0.05f
        c.drawRoundRect(rect, w * 0.3f, w * 0.3f, stroke)
        // visor (olha para o lado em que anda)
        val vx = facing * w * 0.06f
        rect.set(l + w * 0.14f + vx, t + h * 0.26f, l + w * 0.86f + vx, t + h * 0.5f)
        fill.color = 0xFF121628.toInt()
        c.drawRoundRect(rect, w * 0.15f, w * 0.15f, fill)
        fill.color = 0xFF7CC4FF.toInt()
        val blink = if ((animT % 3.2f) < 0.12f) 0.3f else 1f
        rect.set(l + w * 0.26f + vx * 1.5f, t + h * 0.36f, l + w * 0.74f + vx * 1.5f, t + h * (0.36f + 0.06f * blink))
        c.drawRoundRect(rect, w * 0.05f, w * 0.05f, fill)
        // antena
        stroke.color = 0xFFECF1FF.toInt(); stroke.strokeWidth = ts * 0.05f
        val ax = l + w / 2 - facing * w * 0.05f
        c.drawLine(ax, t + h * 0.12f, ax - facing * w * 0.1f, t - h * 0.08f, stroke)
        fill.color = 0xFFFF5CC8.toInt()
        c.drawCircle(ax - facing * w * 0.1f, t - h * 0.1f, w * 0.1f, fill)
    }

    private fun drawParticles(c: Canvas) {
        for (p in particles) {
            fill.color = p.color
            fill.alpha = (255 * min(1f, p.life * 2f)).toInt()
            c.drawCircle(sx(p.x), sy(p.y), p.size * ts, fill)
        }
        fill.alpha = 255
    }

    private fun drawHud(c: Canvas) {
        val pad = ts * 0.45f
        // corações
        for (i in 0 until max(hearts, 3)) heart(c, pad + ts * 0.4f + i * ts * 0.8f, pad + ts * 0.35f, ts * 0.26f, if (i < hearts) 0xFFFF5C7A.toInt() else 0x55FFFFFF)
        // gemas
        val gx = pad + ts * 0.4f + max(hearts, 3) * ts * 0.8f + ts * 0.5f
        gem(c, gx, pad + ts * 0.4f, ts * 0.26f)
        text.textSize = ts * 0.6f
        text.textAlign = Paint.Align.LEFT
        text.color = Color.WHITE
        c.drawText("$gems/$totalGems", gx + ts * 0.4f, pad + ts * 0.6f, text)
        // fase e tempo
        text.textAlign = Paint.Align.RIGHT
        val s = elapsed.toInt()
        c.drawText("${Levels.names[level]}   ${s / 60}:${"%02d".format(s % 60)}", width - pad - (if (showTouch) ts * 1.4f else 0f), pad + ts * 0.6f, text)
    }

    private fun banner(c: Canvas, msg: String, color: Int) {
        text.textAlign = Paint.Align.CENTER
        text.textSize = ts * 1.3f
        text.color = 0xAA000000.toInt()
        c.drawText(msg, width / 2f + ts * 0.06f, height * 0.42f + ts * 0.06f, text)
        text.color = color
        c.drawText(msg, width / 2f, height * 0.42f, text)
        text.color = Color.WHITE
    }

    // ------------------------------------------------------------------ toque

    private class Btn(val id: Int, val label: String) { var cx = 0f; var cy = 0f; var r = 0f }
    private val bLeft = Btn(1, "◀")
    private val bRight = Btn(2, "▶")
    private val bRun = Btn(3, "B")
    private val bJump = Btn(4, "A")
    private val bPause = Btn(5, "II")
    private val touchBtns = listOf(bLeft, bRight, bRun, bJump)
    private val touchKeys = HashMap<Int, Int>()   // dedo -> botão

    private fun layoutTouch(w: Int, h: Int) {
        val r = h * 0.085f
        bLeft.apply { cx = r * 1.5f; cy = h - r * 1.5f; this.r = r }
        bRight.apply { cx = r * 4.0f; cy = h - r * 1.5f; this.r = r }
        bRun.apply { cx = w - r * 4.0f; cy = h - r * 1.3f; this.r = r * 0.85f }
        bJump.apply { cx = w - r * 1.5f; cy = h - r * 1.9f; this.r = r * 1.1f }
        bPause.apply { cx = w - r * 0.9f; cy = r * 0.9f; this.r = r * 0.55f }
    }

    private fun drawTouch(c: Canvas) {
        val pressed = touchKeys.values.toSet()
        text.textAlign = Paint.Align.CENTER
        for (b in touchBtns + bPause) {
            val on = b.id in pressed
            fill.color = if (on) 0xB37CC4FF.toInt() else 0x59000000
            c.drawCircle(b.cx, b.cy, b.r, fill)
            stroke.color = if (on) Color.WHITE else 0xD9FFFFFF.toInt(); stroke.strokeWidth = ts * 0.06f
            c.drawCircle(b.cx, b.cy, b.r, stroke)
            text.textSize = b.r * 0.8f
            text.color = Color.WHITE
            c.drawText(b.label, b.cx, b.cy - (text.descent() + text.ascent()) / 2, text)
        }
    }

    private fun btnAt(x: Float, y: Float): Int {
        for (b in touchBtns) if (hypot(x - b.cx, y - b.cy) <= b.r * 1.35f) return b.id
        // metade esquerda inferior: esquerda/direita pela posição
        if (y > height * 0.55f && x < width * 0.33f) return if (x < (bLeft.cx + bRight.cx) / 2) 1 else 2
        return 0
    }

    private fun applyTouch() {
        val s = touchKeys.values.toSet()
        left = 1 in s; right = 2 in s; run = 3 in s
        jump(4 in s)
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (!showTouch) return super.onTouchEvent(e)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                val i = e.actionIndex
                val x = e.getX(i); val y = e.getY(i)
                if (hypot(x - bPause.cx, y - bPause.cy) <= bPause.r * 1.6f) { events.pauseRequested(); return true }
                val b = btnAt(x, y)
                if (b != 0) { touchKeys[e.getPointerId(i)] = b; performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); applyTouch() }
            }
            MotionEvent.ACTION_MOVE -> {
                var changed = false
                for (i in 0 until e.pointerCount) {
                    val id = e.getPointerId(i)
                    val cur = touchKeys[id] ?: continue
                    val b = btnAt(e.getX(i), e.getY(i))
                    // deslizar entre ◀ e ▶ troca a direção
                    if (b != 0 && b != cur && (b == 1 || b == 2) && (cur == 1 || cur == 2)) { touchKeys[id] = b; changed = true }
                }
                if (changed) applyTouch()
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP -> {
                touchKeys.remove(e.getPointerId(e.actionIndex)); applyTouch()
            }
            MotionEvent.ACTION_CANCEL -> { touchKeys.clear(); applyTouch() }
        }
        return true
    }
}
