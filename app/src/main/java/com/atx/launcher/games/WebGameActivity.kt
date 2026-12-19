package com.atx.launcher.games

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.os.Bundle
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import com.atx.launcher.Backup
import com.atx.launcher.GraphicsPrefs
import com.atx.launcher.PlayTime
import org.json.JSONObject

/**
 * Jogos embutidos feitos em Phaser (HTML5), rodando offline num WebView.
 * Os arquivos ficam em assets/games/<jogo>/. A tela repassa controle físico ao jogo,
 * guarda o progresso em SharedPreferences "minigames" (entra no backup) e conta o tempo jogado.
 */
class WebGameActivity : Activity() {

    companion object {
        const val EXTRA_GAME = "game"
        /** Jogos embutidos: chave da pasta em assets/games → título. */
        val GAMES = linkedMapOf("salto" to "Salto Neon", "vigilia" to "Vigília Rubra")
        fun gameId(key: String) = "builtin:$key"
    }

    private lateinit var web: WebView
    private var key = "salto"
    private var ready = false
    private var playing = false

    @Suppress("DEPRECATION")
    private val prefs by lazy { getSharedPreferences("minigames", Context.MODE_MULTI_PROCESS) }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        key = intent.getStringExtra(EXTRA_GAME)?.takeIf { GAMES.containsKey(it) } ?: run { finish(); return }
        migrateSalto()

        web = WebView(this)
        web.setBackgroundColor(Color.BLACK)
        web.isFocusable = false
        web.isFocusableInTouchMode = false
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            mediaPlaybackRequiresUserGesture = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
        }
        web.webViewClient = object : WebViewClient() {
            // o jogo nunca navega para fora dos arquivos do APK
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
        }
        web.addJavascriptInterface(Bridge(), "XLNative")
        setContentView(web)
        hideSystemUi()
        GraphicsPrefs.applyBrightness(this)
        web.loadUrl("file:///android_asset/games/$key/index.html")
    }

    /** Recordes e fases do Salto Neon antigo (Kotlin) passam para o novo. */
    private fun migrateSalto() {
        if (key != "salto" || prefs.contains("web_salto")) return
        val unlocked = prefs.getInt("salto_unlocked", 0)
        val best = JSONObject()
        for (i in 0 until 3) {
            val t = prefs.getLong("salto_best_t_$i", 0L)
            if (t > 0) best.put(i.toString(), JSONObject().put("t", t).put("g", prefs.getInt("salto_best_g_$i", 0)))
        }
        if (unlocked == 0 && best.length() == 0) return
        val o = JSONObject().put("unlocked", unlocked).put("best", best).put("music", true)
        prefs.edit().putString("web_salto", o.toString()).apply()
    }

    // ------------------------------------------------------------------ ponte com o jogo

    inner class Bridge {
        @JavascriptInterface fun load(game: String): String = prefs.getString("web_$game", "") ?: ""

        @JavascriptInterface fun save(game: String, json: String) {
            if (!GAMES.containsKey(game) || json.length > 200_000) return
            prefs.edit().putString("web_$game", json).commit()
            val ctx = applicationContext
            Thread { Backup.export(ctx) }.start()
        }

        @JavascriptInterface fun exit() = runOnUiThread { finish() }

        @JavascriptInterface fun buzz(ms: Int) = runOnUiThread {
            web.performHapticFeedback(if (ms >= 100) HapticFeedbackConstants.LONG_PRESS else HapticFeedbackConstants.VIRTUAL_KEY)
        }

        @JavascriptInterface fun soundOn(): Boolean =
            getSharedPreferences("launcher", Context.MODE_PRIVATE).getBoolean("sounds", true)

        @JavascriptInterface fun padMode(): Int = GraphicsPrefs.padMode(this@WebGameActivity)

        @JavascriptInterface fun hasPad(): Boolean = hasGamepad()

        @JavascriptInterface fun playing(on: Boolean) = runOnUiThread {
            playing = on
            if (on) clockStart() else clockStop()
        }

        @JavascriptInterface fun ready() = runOnUiThread { ready = true }
    }

    private fun js(code: String) {
        if (::web.isInitialized) web.evaluateJavascript(code, null)
    }

    // ------------------------------------------------------------------ controle físico

    private fun hasGamepad(): Boolean = InputDevice.getDeviceIds().any { id ->
        val d = InputDevice.getDevice(id) ?: return@any false
        !d.isVirtual && ((d.sources and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD ||
            (d.sources and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK)
    }

    private fun send(name: String, down: Boolean, pad: Boolean) {
        js("window.xlKey&&xlKey('$name',${if (down) 1 else 0},${if (pad) 1 else 0})")
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val name = when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_LEFT -> "left"
            KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
            KeyEvent.KEYCODE_DPAD_UP -> "up"
            KeyEvent.KEYCODE_DPAD_DOWN -> "down"
            KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_SPACE -> "a"
            KeyEvent.KEYCODE_BUTTON_B -> "b"
            KeyEvent.KEYCODE_BUTTON_X -> "x"
            KeyEvent.KEYCODE_BUTTON_Y -> "y"
            KeyEvent.KEYCODE_BUTTON_L1, KeyEvent.KEYCODE_BUTTON_L2 -> "l"
            KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_BUTTON_R2 -> "r"
            KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_BUTTON_SELECT, KeyEvent.KEYCODE_MENU -> "start"
            KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE -> "back"
            else -> return super.dispatchKeyEvent(event)
        }
        if (name == "back" && !ready) { if (event.action == KeyEvent.ACTION_UP) finish(); return true }
        if (event.action != KeyEvent.ACTION_DOWN && event.action != KeyEvent.ACTION_UP) return true
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount > 0) return true
        val pad = (event.source and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD ||
            (event.source and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK ||
            (event.source and InputDevice.SOURCE_DPAD) == InputDevice.SOURCE_DPAD
        send(name, event.action == KeyEvent.ACTION_DOWN, pad && name != "back")
        return true
    }

    private var axX = 0
    private var axY = 0

    override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean {
        if ((ev.source and InputDevice.SOURCE_JOYSTICK) != InputDevice.SOURCE_JOYSTICK || ev.action != MotionEvent.ACTION_MOVE)
            return super.dispatchGenericMotionEvent(ev)
        val hx = ev.getAxisValue(MotionEvent.AXIS_HAT_X)
        val hy = ev.getAxisValue(MotionEvent.AXIS_HAT_Y)
        val sx = ev.getAxisValue(MotionEvent.AXIS_X)
        val sy = ev.getAxisValue(MotionEvent.AXIS_Y)
        val nx = when { hx > 0.5f || sx > 0.45f -> 1; hx < -0.5f || sx < -0.45f -> -1; else -> 0 }
        val ny = when { hy > 0.5f || sy > 0.55f -> 1; hy < -0.5f || sy < -0.55f -> -1; else -> 0 }
        if (nx != axX) {
            if (axX < 0) send("left", false, true) else if (axX > 0) send("right", false, true)
            if (nx < 0) send("left", true, true) else if (nx > 0) send("right", true, true)
            axX = nx
        }
        if (ny != axY) {
            if (axY < 0) send("up", false, true) else if (axY > 0) send("down", false, true)
            if (ny < 0) send("up", true, true) else if (ny > 0) send("down", true, true)
            axY = ny
        }
        return true
    }

    // ------------------------------------------------------------------ tempo jogado

    private var since = 0L
    private fun clockStart() { if (since == 0L && playing) since = SystemClock.elapsedRealtime() }
    private fun clockStop() {
        if (since == 0L) return
        PlayTime.add(this, gameId(key), SystemClock.elapsedRealtime() - since)
        since = 0L
    }

    // ------------------------------------------------------------------ ciclo de vida

    override fun onResume() {
        super.onResume()
        if (::web.isInitialized) { web.onResume(); web.resumeTimers() }
        clockStart()
        hideSystemUi()
    }

    override fun onPause() {
        clockStop()
        if (::web.isInitialized) {
            js("window.xlPause&&xlPause()")
            web.onPause()
        }
        Backup.export(this)
        super.onPause()
    }

    override fun onDestroy() {
        if (::web.isInitialized) {
            web.removeJavascriptInterface("XLNative")
            web.destroy()
        }
        super.onDestroy()
    }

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
