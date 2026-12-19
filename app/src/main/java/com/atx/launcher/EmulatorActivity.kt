package com.atx.launcher

import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Environment
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import com.swordfish.libretrodroid.GLRetroView
import com.swordfish.libretrodroid.GLRetroViewData
import com.swordfish.libretrodroid.ShaderConfig
import com.swordfish.libretrodroid.Variable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.zip.ZipInputStream

/**
 * Emulador interno (núcleos libretro via LibretroDroid): PSP (PPSSPP), NES (FCEUmm) e SNES (Snes9x).
 * Roda em processo próprio (":emu") para não afetar o launcher.
 */
class EmulatorActivity : ComponentActivity() {

    companion object {
        const val EXTRA_PATH = "path"
        const val EXTRA_TITLE = "title"
        const val EXTRA_PLATFORM = "platform"
        private const val SYSTEM_VERSION = "1"

        fun coreFile(ctx: Context, p: Platform) = File(ctx.applicationInfo.nativeLibraryDir, p.coreLib ?: "none")
        fun available(ctx: Context, p: Platform?) = p != null && coreFile(ctx, p).isFile

        fun start(ctx: Context, g: Game) {
            val f = g.file ?: return
            ctx.startActivity(
                Intent(ctx, EmulatorActivity::class.java)
                    .putExtra(EXTRA_PATH, f.absolutePath)
                    .putExtra(EXTRA_TITLE, g.title)
                    .putExtra(EXTRA_PLATFORM, (g.platform ?: Platform.PSP).name)
            )
        }
    }

    private var retro: GLRetroView? = null
    private var pad: TouchPad? = null
    private var physicalInput = false
    private val ui = android.os.Handler(android.os.Looper.getMainLooper())
    private var lastInput = android.os.SystemClock.uptimeMillis()
    private var paused = false

    // tempo jogado: conta só com o jogo rodando (sem menu, sem tela apagada)
    private var playingSince = 0L
    private fun clockStart() { if (playingSince == 0L && retro != null) playingSince = android.os.SystemClock.elapsedRealtime() }
    private fun clockStop() {
        if (playingSince == 0L) return
        PlayTime.add(this, "rom:" + File(gamePath).absolutePath, android.os.SystemClock.elapsedRealtime() - playingSince)
        playingSince = 0L
    }

    override fun onResume() {
        super.onResume()
        if (!paused) clockStart()
    }

    override fun onPause() {
        clockStop()
        super.onPause()
    }

    /** Tela acesa só enquanto se joga: pausado ou 5 min sem toque/botão, o Android pode apagar a tela. */
    private val idleCheck = object : Runnable {
        override fun run() {
            val idle = android.os.SystemClock.uptimeMillis() - lastInput > 5 * 60_000L
            retro?.keepScreenOn = !paused && !idle
            ui.postDelayed(this, 30_000)
        }
    }

    private fun touched() {
        lastInput = android.os.SystemClock.uptimeMillis()
        val v = retro ?: return
        if (!paused && !v.keepScreenOn) v.keepScreenOn = true
    }
    private val inputListener = object : android.hardware.input.InputManager.InputDeviceListener {
        override fun onInputDeviceAdded(deviceId: Int) { physicalInput = false; updatePad() }
        override fun onInputDeviceRemoved(deviceId: Int) { physicalInput = false; updatePad() }
        override fun onInputDeviceChanged(deviceId: Int) { updatePad() }
    }

    private fun hasGamepad(): Boolean = android.view.InputDevice.getDeviceIds().any { id ->
        val d = android.view.InputDevice.getDevice(id) ?: return@any false
        val s = d.sources
        !d.isVirtual && ((s and android.view.InputDevice.SOURCE_GAMEPAD) == android.view.InputDevice.SOURCE_GAMEPAD ||
            (s and android.view.InputDevice.SOURCE_JOYSTICK) == android.view.InputDevice.SOURCE_JOYSTICK)
    }

    /** Mostra ou esconde o controle na tela conforme a opção e o controle físico. */
    private fun updatePad() {
        val p = pad ?: return
        val show = when (GraphicsPrefs.padMode(this)) {
            1 -> true
            2 -> false
            else -> !hasGamepad() && !physicalInput
        }
        if (!show) p.releaseAll()
        p.visibility = if (show) View.VISIBLE else View.GONE
    }
    private var menu: Dialog? = null
    private val held = HashSet<Int>()
    private lateinit var gamePath: String
    private lateinit var gameTitle: String
    private var platform = Platform.PSP
    private val isPsp get() = platform == Platform.PSP
    private lateinit var sfx: Sfx

    private val qualityNames = GraphicsPrefs.qualityNames
    private val filterNames = GraphicsPrefs.filterNames
    private var quality: Int
        get() = GraphicsPrefs.quality(this)
        set(v) = GraphicsPrefs.setQuality(this, v)
    private var screenFilter: Int
        get() = GraphicsPrefs.filter(this)
        set(v) = GraphicsPrefs.setFilter(this, v)

    /** Opções do núcleo para cada nível de gráfico (só o PSP tem). */
    private fun graphics(q: Int): Array<Variable> {
        if (!isPsp) return emptyArray()
        val res = listOf("480x272", "960x544", "1440x816", "1920x1088")[q.coerceIn(0, 3)]
        val texScale = listOf("disabled", "disabled", "2x", "3x")[q.coerceIn(0, 3)]
        val aniso = listOf("4x", "16x", "16x", "16x")[q.coerceIn(0, 3)]
        val msaa = listOf("Disabled", "Disabled", "x2", "x4")[q.coerceIn(0, 3)]
        val depost = if (q >= 2) "enabled" else "disabled"
        val filter = if (q >= 1) "Auto max quality" else "Auto"
        return arrayOf(
            Variable("ppsspp_internal_resolution", res),
            Variable("ppsspp_texture_scaling_level", texScale),
            Variable("ppsspp_texture_scaling_type", "xbrz"),
            Variable("ppsspp_texture_deposterize", depost),
            Variable("ppsspp_texture_anisotropic_filtering", aniso),
            Variable("ppsspp_texture_filtering", filter),
            Variable("ppsspp_mulitsample_level", msaa),
            Variable("ppsspp_texture_replacement", "enabled"),
            Variable("ppsspp_fast_memory", "enabled"),
            Variable("ppsspp_frameskip", "disabled")
        )
    }

    private fun shaderFor(f: Int): ShaderConfig = when (f) {
        1 -> ShaderConfig.Sharp
        2 -> ShaderConfig.CUT2()
        else -> ShaderConfig.Default
    }

    /** Pasta visível (memory stick): saves e pacotes de textura HD em PSP/TEXTURES/<ID do jogo>/. */
    private fun savesDir(): File {
        @Suppress("DEPRECATION")
        val root = File(Environment.getExternalStorageDirectory(), "XLauncher")
        if (!isPsp) {
            // NES/SNES: saves de bateria em Armazenamento/XLauncher/NES ou SNES
            val d = File(root, platform.name)
            return try { d.mkdirs(); if (d.isDirectory && d.canWrite()) d else File(filesDir, "saves/" + platform.name).apply { mkdirs() } }
            catch (_: Exception) { File(filesDir, "saves/" + platform.name).apply { mkdirs() } }
        }
        val ext = root
        val internal = File(filesDir, "saves")
        return try {
            ext.mkdirs()
            if (!ext.isDirectory || !ext.canWrite()) return internal.apply { mkdirs() }
            // migra saves antigos (versão 2.0)
            if (internal.isDirectory && File(ext, "PSP").list().isNullOrEmpty()) internal.copyRecursively(ext, overwrite = false)
            File(ext, "PSP/TEXTURES").mkdirs()
            ext
        } catch (_: Exception) {
            internal.apply { mkdirs() }
        }
    }

    /** Estados em Armazenamento/XLauncher/states (não somem ao desinstalar); copia os antigos da memória interna. */
    private val statesDir by lazy {
        val ext = File(Backup.root(), "states")
        val internal = File(filesDir, "states")
        try {
            ext.mkdirs()
            if (ext.isDirectory && ext.canWrite()) {
                internal.listFiles()?.forEach { f -> val t = File(ext, f.name); if (!t.exists()) f.copyTo(t) }
                ext
            } else internal.apply { mkdirs() }
        } catch (_: Exception) {
            internal.apply { mkdirs() }
        }
    }
    private fun stateFile(slot: String) = File(statesDir, Integer.toHexString(gamePath.hashCode()) + "_$slot.state")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        gamePath = intent.getStringExtra(EXTRA_PATH) ?: run { finish(); return }
        gameTitle = intent.getStringExtra(EXTRA_TITLE) ?: File(gamePath).nameWithoutExtension
        platform = try { Platform.valueOf(intent.getStringExtra(EXTRA_PLATFORM) ?: "PSP") } catch (_: Exception) { Platform.PSP }
        sfx = Sfx(this)

        val container = FrameLayout(this)
        container.setBackgroundColor(0xFF000000.toInt())
        setContentView(container)
        hideSystemUi()
        GraphicsPrefs.applyBrightness(this)

        if (!available(this, platform)) {
            Toast.makeText(this, "Núcleo ${platform.label} não encontrado neste APK", Toast.LENGTH_LONG).show()
            finish()
            return
        }

        lifecycleScope.launch {
            val system = withContext(Dispatchers.IO) { if (isPsp) prepareSystem() else File(filesDir, "system").apply { mkdirs() } }
            val saves = withContext(Dispatchers.IO) { savesDir() }
            val rom = withContext(Dispatchers.IO) { romFile() }
            if (rom == null) {
                Toast.makeText(this@EmulatorActivity, "Não achei a ROM dentro do arquivo", Toast.LENGTH_LONG).show()
                finish()
                return@launch
            }
            startCore(container, system, saves, rom)
        }
    }

    /** ROM a abrir: o próprio arquivo, ou a ROM extraída de um .zip (NES/SNES). */
    private fun romFile(): String? {
        val f = File(gamePath)
        if (!f.name.lowercase(java.util.Locale.ROOT).endsWith(".zip")) return gamePath
        return try {
            java.util.zip.ZipFile(f).use { z ->
                val e = z.entries().asSequence().firstOrNull { en ->
                    !en.isDirectory && en.name.substringAfterLast('.', "").lowercase(java.util.Locale.ROOT) in platform.exts
                } ?: return null
                val dir = File(cacheDir, "rom").apply { deleteRecursively(); mkdirs() }
                val out = File(dir, File(e.name).name)
                z.getInputStream(e).use { inp -> out.outputStream().use { inp.copyTo(it) } }
                out.absolutePath
            }
        } catch (_: Exception) { null }
    }

    /** Extrai os arquivos de sistema do PPSSPP (fontes, flash0) uma vez. */
    private fun prepareSystem(): File {
        val sys = File(filesDir, "system")
        val marker = File(sys, ".ppsspp_v$SYSTEM_VERSION")
        if (marker.isFile) return sys
        try {
            assets.open("ppsspp_system.zip").use { input ->
                ZipInputStream(input).use { zip ->
                    var e = zip.nextEntry
                    while (e != null) {
                        var name = e.name.replace('\\', '/')
                        if (!name.startsWith("PPSSPP/")) name = "PPSSPP/$name"
                        val out = File(sys, name)
                        if (!out.canonicalPath.startsWith(sys.canonicalPath)) { e = zip.nextEntry; continue }
                        if (e.isDirectory) out.mkdirs()
                        else {
                            out.parentFile?.mkdirs()
                            out.outputStream().use { zip.copyTo(it) }
                        }
                        e = zip.nextEntry
                    }
                }
            }
            marker.parentFile?.mkdirs()
            marker.createNewFile()
        } catch (_: Exception) {
            // sem os arquivos de sistema o núcleo ainda roda; só algumas fontes podem faltar
        }
        return sys
    }

    private fun startCore(container: FrameLayout, system: File, saves: File, rom: String) {
        val data = GLRetroViewData(this).apply {
            coreFilePath = coreFile(this@EmulatorActivity, platform).absolutePath
            gameFilePath = rom
            systemDirectory = system.absolutePath
            savesDirectory = saves.absolutePath
            variables = graphics(quality)
            shader = shaderFor(screenFilter)
            rumbleEventsEnabled = false
            preferLowLatencyAudio = true
        }
        val view = GLRetroView(this, data)
        retro = view
        lifecycle.addObserver(view)
        container.addView(
            view,
            FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER)
        )
        view.isFocusable = false

        // controle virtual por cima do jogo
        val tp = TouchPad(
            this,
            onKey = { k, down -> touched(); retro?.sendKeyEvent(if (down) KeyEvent.ACTION_DOWN else KeyEvent.ACTION_UP, k, 0) },
            onStick = { x, y -> touched(); retro?.sendMotionEvent(GLRetroView.MOTION_SOURCE_ANALOG_LEFT, x, y, 0) },
            onMenu = { openMenu() },
            labels = if (isPsp) listOf("△", "○", "×", "□") else listOf("X", "A", "B", "Y")
        )
        tp.analog = GraphicsPrefs.padAnalog(this)
        tp.onModeChanged = { GraphicsPrefs.setPadAnalog(this, it) }
        container.addView(tp, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        pad = tp
        updatePad()
        clockStart()
        ui.postDelayed(idleCheck, 30_000)
        (getSystemService(Context.INPUT_SERVICE) as? android.hardware.input.InputManager)?.registerInputDeviceListener(inputListener, null)

        lifecycleScope.launch {
            view.getGLRetroErrors().collect { code -> onCoreError(code) }
        }
        // Continua de onde parou, se houver estado automático.
        val auto = stateFile("auto")
        if (auto.isFile) {
            lifecycleScope.launch {
                view.getGLRetroEvents().first { it is GLRetroView.GLRetroEvents.FrameRendered }
                val ok = withContext(Dispatchers.IO) {
                    try { view.unserializeState(auto.readBytes()) } catch (_: Exception) { false }
                }
                if (ok) toast("Continuando de onde parou · START+SELECT: menu")
            }
        } else {
            toast("START + SELECT: menu")
        }
    }

    private fun onCoreError(code: Int) {
        val msg = when (code) {
            GLRetroView.ERROR_LOAD_LIBRARY -> "Não foi possível carregar o núcleo ${platform.label}"
            GLRetroView.ERROR_LOAD_GAME -> "Não foi possível abrir este jogo"
            GLRetroView.ERROR_GL_NOT_COMPATIBLE -> "Gráficos do aparelho incompatíveis"
            GLRetroView.ERROR_SERIALIZATION -> { toast("Falha ao carregar o estado salvo"); return }
            else -> "Erro no emulador ($code)"
        }
        Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
        finish()
    }

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()

    @Suppress("DEPRECATION")
    private fun hideSystemUi() {
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            or View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUi()
    }

    // ------------------------------------------------------------------ controle

    private val padKeys = setOf(
        KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT,
        KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_BUTTON_B, KeyEvent.KEYCODE_BUTTON_X, KeyEvent.KEYCODE_BUTTON_Y,
        KeyEvent.KEYCODE_BUTTON_L1, KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_BUTTON_L2, KeyEvent.KEYCODE_BUTTON_R2,
        KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_BUTTON_SELECT,
        KeyEvent.KEYCODE_BUTTON_THUMBL, KeyEvent.KEYCODE_BUTTON_THUMBR
    )

    /** Layout Android (A embaixo) → RetroPad (B embaixo): troca A/B e X/Y. PSP: B=×, A=○, Y=□, X=△. */
    private fun mapKey(k: Int): Int = when (k) {
        KeyEvent.KEYCODE_BUTTON_A -> KeyEvent.KEYCODE_BUTTON_B
        KeyEvent.KEYCODE_BUTTON_B -> KeyEvent.KEYCODE_BUTTON_A
        KeyEvent.KEYCODE_BUTTON_X -> KeyEvent.KEYCODE_BUTTON_Y
        KeyEvent.KEYCODE_BUTTON_Y -> KeyEvent.KEYCODE_BUTTON_X
        else -> k
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        touched()
        val view = retro ?: return super.dispatchKeyEvent(event)
        if (menu != null) return super.dispatchKeyEvent(event)
        val k = event.keyCode
        if (k == KeyEvent.KEYCODE_BACK || k == KeyEvent.KEYCODE_BUTTON_MODE || k == KeyEvent.KEYCODE_MENU) {
            if (event.action == KeyEvent.ACTION_UP) openMenu()
            return true
        }
        if (k !in padKeys) return super.dispatchKeyEvent(event)
        if (!physicalInput && pad?.visibility == View.VISIBLE) { physicalInput = true; updatePad() }
        when (event.action) {
            KeyEvent.ACTION_DOWN -> {
                if (event.repeatCount > 0) return true
                held.add(k)
                if (KeyEvent.KEYCODE_BUTTON_START in held && KeyEvent.KEYCODE_BUTTON_SELECT in held) {
                    releaseAll()
                    openMenu()
                    return true
                }
            }
            KeyEvent.ACTION_UP -> held.remove(k)
        }
        view.sendKeyEvent(event.action, mapKey(k), 0)
        return true
    }

    private fun releaseAll() {
        val view = retro ?: return
        for (k in held) view.sendKeyEvent(KeyEvent.ACTION_UP, mapKey(k), 0)
        held.clear()
    }

    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
        touched()
        val view = retro
        if (view != null && menu == null && (event.source and android.view.InputDevice.SOURCE_JOYSTICK) == android.view.InputDevice.SOURCE_JOYSTICK) {
            view.sendMotionEvent(GLRetroView.MOTION_SOURCE_DPAD, event.getAxisValue(MotionEvent.AXIS_HAT_X), event.getAxisValue(MotionEvent.AXIS_HAT_Y), 0)
            view.sendMotionEvent(GLRetroView.MOTION_SOURCE_ANALOG_LEFT, event.getAxisValue(MotionEvent.AXIS_X), event.getAxisValue(MotionEvent.AXIS_Y), 0)
            view.sendMotionEvent(GLRetroView.MOTION_SOURCE_ANALOG_RIGHT, event.getAxisValue(MotionEvent.AXIS_Z), event.getAxisValue(MotionEvent.AXIS_RZ), 0)
            return true
        }
        return super.dispatchGenericMotionEvent(event)
    }

    // ------------------------------------------------------------------ menu de pausa

    private fun pauseEmu() {
        pad?.releaseAll()
        paused = true
        clockStop()
        val v = retro ?: return
        v.keepScreenOn = false
        v.audioEnabled = false
        v.onPause()
    }

    private fun resumeEmu() {
        paused = false
        clockStart()
        lastInput = android.os.SystemClock.uptimeMillis()
        val v = retro ?: return
        v.keepScreenOn = true
        v.onResume()
        v.audioEnabled = true
        hideSystemUi()
    }

    private fun openMenu(focus: Int = 0) {
        if (menu != null || retro == null) return
        if (focus == 0) { pauseEmu(); sfx.open() }
        val entries = ArrayList<Pair<String, () -> Unit>>()
        entries.add(Pair("Continuar", { closeMenu() }))
        if (isPsp) entries.add(Pair("Gráficos: ${qualityNames[quality.coerceIn(0, 3)]}", {
            quality = (quality + 1) % qualityNames.size
            retro?.updateVariables(*graphics(quality))
            toast("Gráficos: ${qualityNames[quality]}" + if (quality >= 2) " · pode pesar no desempenho" else "")
            menu = null
            openMenu(1)
        }))
        entries.add(Pair("Filtro de tela: ${filterNames[screenFilter.coerceIn(0, 2)]}", {
            screenFilter = (screenFilter + 1) % filterNames.size
            retro?.shader = shaderFor(screenFilter)
            menu = null
            openMenu(if (isPsp) 2 else 1)
        }))
        entries.add(Pair("Controle na tela: ${GraphicsPrefs.padNames[GraphicsPrefs.padMode(this)]}", {
            GraphicsPrefs.setPadMode(this, (GraphicsPrefs.padMode(this) + 1) % GraphicsPrefs.padNames.size)
            physicalInput = false
            updatePad()
            menu = null
            openMenu(if (isPsp) 3 else 2)
        }))
        entries.add(Pair("Salvar estado", { saveState("slot1", "Estado salvo"); closeMenu() }))
        if (stateFile("slot1").isFile) entries.add(Pair("Carregar estado", { loadState("slot1"); closeMenu() }))
        entries.add(Pair("Reiniciar jogo", {
            stateFile("auto").delete()
            retro?.reset(false)
            closeMenu()
        }))
        entries.add(Pair("Sair do jogo", { exitGame() }))
        menu = StyledMenu.show(this, gameTitle, entries, focus, onFocus = { sfx.move() }, onDismiss = { closeMenu() })
    }

    private fun closeMenu() {
        menu = null
        resumeEmu()
    }

    /** Chamado com a emulação pausada: usa a thread atual. */
    private fun saveState(slot: String, msg: String?): Boolean {
        val v = retro ?: return false
        return try {
            val bytes = v.serializeState(false)
            if (bytes.isEmpty()) return false
            stateFile(slot).writeBytes(bytes)
            if (msg != null) toast(msg)
            true
        } catch (_: Exception) {
            if (msg != null) toast("Não foi possível salvar")
            false
        }
    }

    private fun loadState(slot: String) {
        val v = retro ?: return
        val f = stateFile(slot)
        val ok = try { f.isFile && v.unserializeState(f.readBytes(), false) } catch (_: Exception) { false }
        toast(if (ok) "Estado carregado" else "Não foi possível carregar")
    }

    private fun exitGame() {
        saveState("auto", null)
        clockStop()
        Backup.export(this)
        menu = null
        finish()
    }

    /** Saiu pelo botão Início ou trocou de app: salva o ponto e fecha o emulador (não fica gastando em segundo plano). */
    override fun onStop() {
        super.onStop()
        if (!isFinishing && !isChangingConfigurations && retro != null) {
            saveState("auto", null)
            clockStop()
            Backup.export(this)
            // tela apagada (botão de energia): mantém o jogo; foi para outro app/Início: fecha
            val pm = getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
            if (pm?.isInteractive != false) finish()
        }
    }

    override fun onDestroy() {
        ui.removeCallbacksAndMessages(null)
        try { (getSystemService(Context.INPUT_SERVICE) as? android.hardware.input.InputManager)?.unregisterInputDeviceListener(inputListener) } catch (_: Exception) { }
        super.onDestroy()
        try { sfx.release() } catch (_: Exception) { }
        if (isFinishing) {
            // processo próprio do emulador: encerra para liberar o núcleo nativo
            android.os.Process.killProcess(android.os.Process.myPid())
        }
    }
}
