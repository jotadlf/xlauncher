package com.atx.launcher.salto

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.Bundle
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.Toast
import com.atx.launcher.Backup
import com.atx.launcher.GraphicsPrefs
import com.atx.launcher.PlayTime
import com.atx.launcher.R
import com.atx.launcher.StyledMenu

/** Tela do Salto Neon: escolha de fase, pausa, controle físico e na tela, sons e tempo jogado. */
class SaltoActivity : Activity(), SaltoView.Events {

    companion object {
        const val GAME_ID = "builtin:salto"
    }

    private lateinit var view: SaltoView
    private var menu: Dialog? = null
    private lateinit var pool: SoundPool
    private val sounds = HashMap<String, Int>()
    private var soundOn = true

    @Suppress("DEPRECATION")
    private val prefs by lazy { getSharedPreferences("minigames", Context.MODE_MULTI_PROCESS) }
    private var unlocked: Int
        get() = prefs.getInt("salto_unlocked", 0)
        set(v) { prefs.edit().putInt("salto_unlocked", v).apply() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        view = SaltoView(this, this)
        setContentView(view)
        hideSystemUi()
        GraphicsPrefs.applyBrightness(this)
        soundOn = getSharedPreferences("launcher", Context.MODE_PRIVATE).getBoolean("sounds", true)

        pool = SoundPool.Builder().setMaxStreams(6).setAudioAttributes(
            AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        ).build()
        mapOf(
            "jump" to R.raw.salto_jump, "gem" to R.raw.salto_gem, "stomp" to R.raw.salto_stomp,
            "hurt" to R.raw.salto_hurt, "bump" to R.raw.salto_bump, "break" to R.raw.salto_break,
            "power" to R.raw.salto_power, "win" to R.raw.salto_win
        ).forEach { (k, id) -> sounds[k] = pool.load(this, id, 1) }

        view.load(unlocked.coerceAtMost(Levels.maps.size - 1))
        updateTouch()
        view.post { chooseLevel(first = true) }
    }

    // ------------------------------------------------------------------ eventos do jogo

    override fun sound(name: String) {
        if (!soundOn) return
        val id = sounds[name] ?: return
        val vol = if (name == "jump") 0.45f else 0.7f
        pool.play(id, vol, vol, 1, 0, 1f)
    }

    override fun levelWon(level: Int, timeMs: Long, gems: Int, totalGems: Int) {
        clockStop()
        val bestT = prefs.getLong("salto_best_t_$level", 0L)
        val bestG = prefs.getInt("salto_best_g_$level", 0)
        val e = prefs.edit()
        val newRecord = bestT == 0L || timeMs < bestT
        if (newRecord) e.putLong("salto_best_t_$level", timeMs)
        if (gems > bestG) e.putInt("salto_best_g_$level", gems)
        e.apply()
        if (level + 1 > unlocked && level + 1 < Levels.maps.size) unlocked = level + 1
        Backup.export(this)
        val last = level == Levels.maps.size - 1
        val entries = ArrayList<Pair<String, () -> Unit>>()
        if (!last) entries.add(Pair("Próxima fase", { startLevel(level + 1) }))
        entries.add(Pair("Jogar de novo", { startLevel(level) }))
        entries.add(Pair("Escolher fase", { chooseLevel(false) }))
        entries.add(Pair("Sair", { finish() }))
        val msg = "Tempo: ${fmt(timeMs)}" + (if (newRecord) "  ·  novo recorde!" else "  ·  recorde ${fmt(bestT)}") +
            "\nGemas: $gems de $totalGems" + if (last) "\n\nVocê zerou o Salto Neon!" else ""
        show(if (last) "Você zerou!" else "Fase concluída!", entries, msg, onBack = { chooseLevel(false) })
    }

    override fun pauseRequested() = openPause()

    // ------------------------------------------------------------------ menus

    private fun fmt(ms: Long): String { val s = ms / 1000; return "${s / 60}:${"%02d".format(s % 60)}" }

    private fun show(title: String, entries: List<Pair<String, () -> Unit>>, message: String? = null, onBack: () -> Unit) {
        view.paused = true
        menu = StyledMenu.show(this, title, entries, 0, onPick = { menu = null }, onDismiss = { menu = null; onBack() }, message = message)
    }

    private fun chooseLevel(first: Boolean) {
        val entries = ArrayList<Pair<String, () -> Unit>>()
        for (i in Levels.maps.indices) {
            val name = "${i + 1}. ${Levels.names[i]}"
            if (i <= unlocked) {
                val t = prefs.getLong("salto_best_t_$i", 0L)
                val g = prefs.getInt("salto_best_g_$i", 0)
                val info = if (t > 0) "${fmt(t)} · ◆ $g" else "nova"
                entries.add(Pair("$name: $info", { startLevel(i) }))
            } else {
                entries.add(Pair("$name: bloqueada", {
                    Toast.makeText(this, "Termine a fase anterior para liberar", Toast.LENGTH_SHORT).show()
                    chooseLevel(first)
                }))
            }
        }
        entries.add(Pair("Sair", { finish() }))
        show("Salto Neon", entries, if (first) "Ⓐ pula (segure para pular mais alto) · Ⓑ corre · START pausa\nPise nas gosmas verdes, fuja dos espinhos e chegue ao portal." else null,
            onBack = { if (first) finish() else openPause() })
    }

    private fun startLevel(i: Int) {
        view.load(i)
        view.start()
        view.paused = false
        clockStart()
        hideSystemUi()
    }

    private fun openPause() {
        if (menu != null) return
        clockStop()
        val entries = ArrayList<Pair<String, () -> Unit>>()
        entries.add(Pair("Continuar", { resumeGame() }))
        entries.add(Pair("Reiniciar fase", { startLevel(view.currentLevel()) }))
        entries.add(Pair("Escolher fase", { chooseLevel(false) }))
        entries.add(Pair("Sair", { finish() }))
        show("Pausa", entries, onBack = { resumeGame() })
    }

    private fun resumeGame() {
        view.paused = false
        view.start()
        clockStart()
        hideSystemUi()
    }

    // ------------------------------------------------------------------ tempo jogado

    private var since = 0L
    private fun clockStart() { if (since == 0L && !view.paused) since = SystemClock.elapsedRealtime() }
    private fun clockStop() {
        if (since == 0L) return
        PlayTime.add(this, GAME_ID, SystemClock.elapsedRealtime() - since)
        since = 0L
    }

    override fun onResume() {
        super.onResume()
        view.startLoop()
        clockStart()
    }

    override fun onPause() {
        clockStop()
        view.stopLoop()
        if (menu == null && !isFinishing) openPause()   // volta pausado
        Backup.export(this)
        super.onPause()
    }

    override fun onDestroy() {
        menu?.setOnDismissListener(null)
        menu?.dismiss()
        pool.release()
        super.onDestroy()
    }

    // ------------------------------------------------------------------ controle físico

    private var physical = false

    private fun hasGamepad(): Boolean = InputDevice.getDeviceIds().any { id ->
        val d = InputDevice.getDevice(id) ?: return@any false
        !d.isVirtual && ((d.sources and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD ||
            (d.sources and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK)
    }

    private fun updateTouch() {
        view.showTouch = when (GraphicsPrefs.padMode(this)) {
            1 -> true
            2 -> false
            else -> !hasGamepad() && !physical
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (menu != null) return super.dispatchKeyEvent(event)
        val down = event.action == KeyEvent.ACTION_DOWN
        if (event.action != KeyEvent.ACTION_DOWN && event.action != KeyEvent.ACTION_UP) return super.dispatchKeyEvent(event)
        when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_LEFT -> view.left = down
            KeyEvent.KEYCODE_DPAD_RIGHT -> view.right = down
            KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_SPACE -> { if (event.repeatCount == 0) view.jump(down) }
            KeyEvent.KEYCODE_BUTTON_B, KeyEvent.KEYCODE_BUTTON_X, KeyEvent.KEYCODE_BUTTON_Y,
            KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_BUTTON_L1 -> view.run = down
            KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_BUTTON_SELECT, KeyEvent.KEYCODE_MENU,
            KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE -> { if (!down) openPause() }
            KeyEvent.KEYCODE_DPAD_DOWN -> { }
            else -> return super.dispatchKeyEvent(event)
        }
        if (!physical && event.source and InputDevice.SOURCE_GAMEPAD == InputDevice.SOURCE_GAMEPAD) { physical = true; updateTouch() }
        return true
    }

    private var hatX = 0
    private var stickX = 0

    override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean {
        if (menu != null) return super.dispatchGenericMotionEvent(ev)
        if ((ev.source and InputDevice.SOURCE_JOYSTICK) != InputDevice.SOURCE_JOYSTICK || ev.action != MotionEvent.ACTION_MOVE)
            return super.dispatchGenericMotionEvent(ev)
        val hx = ev.getAxisValue(MotionEvent.AXIS_HAT_X)
        hatX = if (hx > 0.5f) 1 else if (hx < -0.5f) -1 else 0
        val sx = ev.getAxisValue(MotionEvent.AXIS_X)
        stickX = if (sx > 0.45f) 1 else if (sx < -0.45f) -1 else 0
        val dir = if (hatX != 0) hatX else stickX
        view.left = dir < 0
        view.right = dir > 0
        val hy = ev.getAxisValue(MotionEvent.AXIS_HAT_Y)
        if (hy < -0.5f) view.jump(true) else if (hatUpWasJump) view.jump(false)
        hatUpWasJump = hy < -0.5f
        if (!physical) { physical = true; updateTouch() }
        return true
    }

    private var hatUpWasJump = false

    @Suppress("DEPRECATION")
    private fun hideSystemUi() {
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUi()
    }
}
