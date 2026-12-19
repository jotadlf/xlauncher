package com.atx.launcher

import android.Manifest
import android.app.Activity
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.StrictMode
import android.os.SystemClock
import android.provider.DocumentsContract
import android.provider.Settings
import android.util.TypedValue
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.recyclerview.widget.LinearSnapHelper
import androidx.recyclerview.widget.RecyclerView
import java.io.File
import java.text.SimpleDateFormat
import java.util.Collections
import java.util.Date
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class MainActivity : Activity() {

    private lateinit var prefs: Prefs
    private lateinit var covers: CoverManager
    private lateinit var adapter: CardAdapter
    private lateinit var lm: CarouselLayoutManager

    private lateinit var rv: RecyclerView
    private lateinit var tabs: LinearLayout
    private lateinit var topMenu: LinearLayout
    private lateinit var tabsScroll: HorizontalScrollView
    private lateinit var bg: ImageView
    private lateinit var bg2: ImageView
    private lateinit var sfx: Sfx
    private lateinit var titleView: TextView
    private lateinit var sub: TextView
    private lateinit var status: TextView
    private lateinit var clock: TextView

    private val main = Handler(Looper.getMainLooper())
    private val io: ExecutorService = Executors.newFixedThreadPool(2)
    private val net: ExecutorService = Executors.newSingleThreadExecutor()
    private val bgNet: ExecutorService = Executors.newSingleThreadExecutor()
    private val noBg: MutableSet<String> = Collections.synchronizedSet(HashSet())
    private val pending: MutableSet<String> = Collections.synchronizedSet(HashSet())
    private val icons = HashMap<String, Drawable>()

    var cardW = 0
    var cardH = 0
    var wideW = 0
    var wideH = 0

    private var sections: List<Pair<Section, List<Game>>> = emptyList()
    private var secIndex = 0
    private val selById = HashMap<Section, String>()
    private val allById = HashMap<String, Game>()
    private var romRoots: List<File> = emptyList()

    private var loading = false
    private var lastLoad = 0L
    private var askedStorage = false

    // ------------------------------------------------------------------ ciclo de vida

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Permite passar caminho file:// para emuladores (padrão em launchers de emulação).
        StrictMode.setVmPolicy(StrictMode.VmPolicy.Builder().build())
        setContentView(R.layout.activity_main)

        prefs = Prefs(this)
        covers = CoverManager(this)

        rv = findViewById(R.id.list)
        tabs = findViewById(R.id.tabs)
        topMenu = findViewById(R.id.topMenu)
        tabsScroll = findViewById(R.id.tabsScroll)
        bg = findViewById(R.id.bg)
        bg2 = findViewById(R.id.bg2)
        sfx = Sfx(this)
        sfx.enabled = prefs.sounds
        titleView = findViewById(R.id.title)
        sub = findViewById(R.id.sub)
        status = findViewById(R.id.status)
        clock = findViewById(R.id.clock)
        titleView.typeface = Fonts.bold(this)
        sub.typeface = Fonts.medium(this)
        status.typeface = Fonts.medium(this)
        clock.typeface = Fonts.semi(this)
        findViewById<TextView>(R.id.hint).typeface = Fonts.medium(this)
        setupBrightness()

        val dm = resources.displayMetrics
        val shortSide = minOf(dm.widthPixels, dm.heightPixels)
        cardH = (shortSide * 0.58f).toInt()
        cardW = (cardH * 0.72f).toInt()
        wideH = (cardH * 0.80f).toInt()
        wideW = (wideH * 16f / 9f).toInt()

        adapter = CardAdapter(this)
        lm = CarouselLayoutManager(this)
        rv.layoutManager = lm
        rv.adapter = adapter
        rv.itemAnimator = null
        rv.setHasFixedSize(true)
        rv.isFocusable = false
        rv.descendantFocusability = android.view.ViewGroup.FOCUS_BLOCK_DESCENDANTS
        rv.addOnLayoutChangeListener { _, l, _, r, _, oldL, _, oldR, _ ->
            if (r - l != oldR - oldL) {
                updatePadding()
                rv.post { centerOn(adapter.selected, false) }
            }
        }
        LinearSnapHelper().attachToRecyclerView(rv)
        rv.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrollStateChanged(recyclerView: RecyclerView, newState: Int) {
                if (newState == RecyclerView.SCROLL_STATE_IDLE) {
                    val c = lm.centerPosition()
                    if (c != RecyclerView.NO_POSITION && c != adapter.selected) select(c, false)
                }
            }
        })

        renderTopMenu()

        pendingSection = Section.FAVORITES
        ensureStorage()
    }

    private var pendingSection: Section? = null

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        if (intent?.hasCategory(Intent.CATEGORY_HOME) == true && sections.isNotEmpty()) {
            setTopFocus(-1)
            val fav = sections.indexOfFirst { it.first == Section.FAVORITES }
            val target = if (fav >= 0 && sections[fav].second.isNotEmpty()) fav else sections.indexOfFirst { it.first == Section.GAMES }
            if (target >= 0 && target != secIndex) { secIndex = target; renderTabs(); showSection(false) }
        }
    }

    override fun onResume() {
        super.onResume()
        hideSystemUi()
        tick.run()
        // reinstalação: recupera favoritos, apps, tempo jogado e configurações da pasta XLauncher
        if (hasStorage() && !Backup.checked(this) && Backup.restoreIfNeeded(this)) {
            toast("Configurações recuperadas da pasta XLauncher")
            sfx.enabled = prefs.sounds
            GraphicsPrefs.applyBrightness(this)
            lastLoad = 0L
            reload(true)
        } else reload(false)
        refreshPlayTimes()
        maybeAskHome()
    }

    override fun onPause() {
        super.onPause()
        main.removeCallbacks(tick)
        currentSection()?.let { prefs.lastSection = it.name }
        if (hasStorage()) io.execute { Backup.export(this) }
    }

    override fun onDestroy() {
        super.onDestroy()
        io.shutdownNow()
        net.shutdownNow()
        bgNet.shutdownNow()
        sfx.release()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUi()
    }

    @Suppress("DEPRECATION")
    private fun hideSystemUi() {
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            or View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN)
    }

    private val tick = object : Runnable {
        override fun run() {
            val time = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
            val b = try { registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) } catch (_: Exception) { null }
            val level = b?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = b?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
            clock.text = if (level >= 0 && scale > 0) "${level * 100 / scale}%   $time" else time
            main.postDelayed(this, 60_000)
        }
    }

    // ------------------------------------------------------------------ permissões

    private fun hasStorage(): Boolean = when {
        Build.VERSION.SDK_INT >= 30 -> Environment.isExternalStorageManager()
        Build.VERSION.SDK_INT >= 23 -> checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        else -> true
    }

    private fun ensureStorage() {
        if (hasStorage() || askedStorage) return
        askedStorage = true
        if (Build.VERSION.SDK_INT >= 30) {
            StyledMenu.show(this, "Acesso às ROMs", listOf(
                Pair("Permitir", { openAllFilesSettings() }),
                Pair("Agora não", {})
            ), message = "Para ler a pasta de ROMs, permita \"Acesso a todos os arquivos\" na próxima tela.")
        } else if (Build.VERSION.SDK_INT >= 23) {
            requestPermissions(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE), 7)
        }
    }

    private fun openAllFilesSettings() {
        if (Build.VERSION.SDK_INT < 30) return
        try {
            startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:$packageName")))
        } catch (_: Exception) {
            try { startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)) } catch (_: Exception) { }
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        reload(true)
    }

    // ------------------------------------------------------------------ biblioteca

    private fun currentRoots(): List<File> {
        val chosen = prefs.romFolders.map { File(it) }.filter { it.isDirectory }
        if (prefs.romFolders.isNotEmpty()) return chosen
        return listOfNotNull(Library.defaultRomRoot())
    }

    private fun reload(force: Boolean) {
        if (loading) return
        if (!force && sections.isNotEmpty()) {
            // Voltar à tela inicial: só confere os apps (rápido). Pastas de ROMs: no máximo a cada 15 min ou com Ⓨ.
            if (SystemClock.elapsedRealtime() - lastLoad < 15 * 60_000L) {
                refreshApps { }
                return
            }
        }
        loading = true
        io.execute {
            val apps = Library.scanApps(this, prefs)
            val roots = if (hasStorage()) currentRoots() else emptyList()
            val roms = Library.scanRoms(roots)
            main.post {
                loading = false
                lastLoad = SystemClock.elapsedRealtime()
                romRoots = roots
                rebuild(apps, roms, roots)
                if (force) {
                    val n = roms.values.sumOf { it.size }
                    toast("$n ROMs em ${roots.size} pasta(s)")
                }
            }
        }
    }

    /** Relê só a lista de apps (rápido) e depois executa [after]. */
    /** Jogos embutidos no XLauncher. */
    private val builtins = com.atx.launcher.games.WebGameActivity.GAMES.map { (k, title) ->
        Game(com.atx.launcher.games.WebGameActivity.gameId(k), title, Section.GAMES, builtin = k)
    }

    private fun refreshApps(after: () -> Unit) {
        io.execute {
            val apps = Library.scanApps(this, prefs)
            main.post { rebuild(apps, lastRoms, romRoots); after() }
        }
    }

    private var lastApps: Pair<List<Game>, List<Game>> = emptyList<Game>() to emptyList()
    private var lastRoms: Map<Section, List<Game>> = emptyMap()

    private fun rebuild(apps: Pair<List<Game>, List<Game>>?, roms: Map<Section, List<Game>>?, roots: List<File>?) {
        if (apps != null) {
            // preserva o estado das capas de jogos já conhecidos
            val old = HashMap(allById)
            fun keep(list: List<Game>) = list.map { g ->
                val o = old[g.id]
                if (o != null && o.section == g.section) o else g
            }
            lastApps = keep(apps.first) to keep(apps.second)
            lastRoms = (roms ?: emptyMap()).mapValues { keep(it.value) }
            allById.clear()
            lastApps.first.forEach { allById[it.id] = it }
            lastApps.second.forEach { allById[it.id] = it }
            lastRoms.values.forEach { l -> l.forEach { allById[it.id] = it } }
            builtins.forEach { allById[it.id] = it }

            status.text = when {
                !hasStorage() -> "Sem permissão de arquivos · START"
                roots == null || roots.isEmpty() -> "Pasta ROMs não encontrada · START"
                lastRoms.values.all { it.isEmpty() } && Detect.Stats.archives.isNotEmpty() ->
                    "${Detect.Stats.archives.size} arquivo(s) compactado(s): extraia o ISO"
                lastRoms.values.all { it.isEmpty() } -> "Nenhuma ROM · START → Diagnóstico"
                roots.size == 1 -> roots[0].absolutePath
                else -> "${roots.size} pastas de ROMs"
            }
        }

        val starting = pendingSection
        val prevSection = currentSection() ?: pendingSection
        pendingSection = null

        // Aba única: jogos Android + PSP, em ordem alfabética.
        val games = (lastApps.first + lastRoms[Section.GAMES].orEmpty() + builtins)
            .sortedBy { it.title.lowercase(Locale.ROOT) }
        val pinned = prefs.appsTab()
        val byPkg = lastApps.second.groupBy { it.pkg }
        val appsTab = pinned.mapNotNull { byPkg[it]?.firstOrNull() }
        val favs = prefs.favorites()
        val favList = (games + appsTab).filter { it.id in favs }
        sections = listOf(Section.FAVORITES to favList, Section.GAMES to games, Section.APPS to appsTab)

        // Abre em FAVORITOS; sem favoritos ainda, cai em JOGOS.
        val target = if (starting == Section.FAVORITES && favList.isEmpty()) Section.GAMES else prevSection
        val idx = sections.indexOfFirst { it.first == target }
        secIndex = if (idx >= 0) idx else 0
        renderTabs()
        showSection(false)
    }

    private fun currentSection(): Section? = sections.getOrNull(secIndex)?.first

    // ------------------------------------------------------------------ UI

    private fun dp(v: Int): Int = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    private fun renderTabs() {
        tabs.removeAllViews()
        sections.forEachIndexed { i, (sec, _) ->
            val t = TextView(this)
            t.text = sec.label
            t.textSize = 16f
            t.letterSpacing = 0.10f
            t.setPadding(dp(10), dp(6), dp(10), dp(6))
            val on = i == secIndex
            t.setTextColor(if (on) 0xFFF2F3F5.toInt() else 0xFF5F626B.toInt())
            t.typeface = if (on) Fonts.bold(this) else Fonts.semi(this)
            t.setOnClickListener { secIndex = i; sfx.section(); renderTabs(); showSection(false) }
            tabs.addView(t)
        }
        tabs.post {
            val v = tabs.getChildAt(secIndex) ?: return@post
            tabsScroll.smoothScrollTo((v.left - dp(40)).coerceAtLeast(0), 0)
        }
    }

    // ---------- menu superior

    private class TopItem(val icon: () -> Int, val label: String, val action: () -> Unit)

    /** -1 = foco nos jogos; >= 0 = item do menu superior. */
    private var topFocus = -1

    private val topItems: List<TopItem> by lazy {
        listOf(
            TopItem({ R.drawable.ic_settings }, "Opções") { sfx.open(); openSettings() }
        )
    }

    private fun renderTopMenu() {
        topMenu.removeAllViews()
        topItems.forEachIndexed { i, item ->
            val row = LinearLayout(this)
            row.orientation = LinearLayout.HORIZONTAL
            row.gravity = android.view.Gravity.CENTER_VERTICAL
            row.background = getDrawable(R.drawable.top_item)
            row.setPadding(dp(10), dp(5), dp(12), dp(5))
            val sel = i == topFocus
            row.isSelected = sel
            val icon = ImageView(this)
            icon.setImageResource(item.icon())
            icon.setColorFilter(if (sel) 0xFFF2F3F5.toInt() else 0xFF8A8D96.toInt())
            row.addView(icon, LinearLayout.LayoutParams(dp(18), dp(18)))
            val t = TextView(this)
            t.text = item.label
            t.textSize = 14f
            t.typeface = Fonts.semi(this)
            t.setTextColor(if (sel) 0xFFF2F3F5.toInt() else 0xFF8A8D96.toInt())
            t.setPadding(dp(6), 0, 0, 0)
            row.addView(t)
            row.setOnClickListener { topFocus = -1; renderTopMenu(); item.action() }
            val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            lp.rightMargin = dp(4)
            topMenu.addView(row, lp)
        }
    }

    private val topTimeout = Runnable { if (topFocus >= 0) { topFocus = -1; renderTopMenu() } }

    private fun setTopFocus(i: Int) {
        val n = i.coerceIn(-1, topItems.size - 1)
        main.removeCallbacks(topTimeout)
        if (n >= 0) main.postDelayed(topTimeout, 6000)
        if (n == topFocus) return
        topFocus = n
        sfx.move()
        renderTopMenu()
    }

    /** Controle quando o foco está no menu superior. */
    private fun topMenuKey(code: Int, first: Boolean) {
        main.removeCallbacks(topTimeout)
        main.postDelayed(topTimeout, 6000)
        when (code) {
            KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_BUTTON_L1 -> if (first) {
                setTopFocus(-1)
                switchSection(if (code == KeyEvent.KEYCODE_BUTTON_R1) 1 else -1)
            }
            KeyEvent.KEYCODE_DPAD_LEFT -> if (topFocus > 0) setTopFocus(topFocus - 1)
            KeyEvent.KEYCODE_DPAD_RIGHT -> if (topFocus < topItems.size - 1) setTopFocus(topFocus + 1)
            KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_BUTTON_B -> if (first) setTopFocus(-1)
            KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_DPAD_CENTER,
            KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> if (first) topItems[topFocus].action()
            KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_BUTTON_SELECT,
            KeyEvent.KEYCODE_MENU -> if (first) { sfx.open(); openSettings() }
            else -> { }
        }
    }

    private fun showSection(animate: Boolean) {
        val (sec, items) = sections.getOrNull(secIndex) ?: return
        adapter.wide = sec == Section.APPS
        updatePadding()
        adapter.items = items
        val selId = selById[sec]
        val pos = items.indexOfFirst { it.id == selId }
        adapter.selected = if (pos >= 0) pos else 0
        adapter.notifyDataSetChanged()
        rv.post { centerOn(adapter.selected, animate) }
        updateInfo()
    }

    /** Recuo lateral para o card em foco ficar no centro (cards de app são mais largos). */
    private fun updatePadding() {
        val w = rv.width
        if (w <= 0) return
        val itemW = if (adapter.wide) wideW else cardW
        val pad = (w / 2 - itemW / 2 - dp(4)).coerceAtLeast(0)
        if (rv.paddingLeft != pad) rv.setPadding(pad, 0, pad, 0)
    }

    private fun centerOn(pos: Int, smooth: Boolean) {
        if (pos < 0 || pos >= adapter.itemCount) return
        if (smooth) {
            rv.smoothScrollToPosition(pos)
        } else {
            rv.stopScroll()
            lm.scrollToPositionWithOffset(pos, 0)
            rv.post { lm.applyScale() }
        }
    }

    private fun selectedGame(): Game? = adapter.items.getOrNull(adapter.selected)

    private fun moveSel(delta: Int) {
        if (adapter.itemCount == 0) return
        val n = (adapter.selected + delta).coerceIn(0, adapter.itemCount - 1)
        select(n)
    }

    private fun select(n: Int, scroll: Boolean = true) {
        val old = adapter.selected
        if (n == old) return
        adapter.selected = n
        adapter.notifyItemChanged(old, "sel")
        adapter.notifyItemChanged(n, "sel")
        if (scroll) { centerOn(n, true); sfx.move() }
        currentSection()?.let { s -> adapter.items.getOrNull(n)?.let { selById[s] = it.id } }
        updateInfo()
    }

    private fun switchSection(delta: Int) {
        if (sections.size < 2) return
        secIndex = (secIndex + delta + sections.size) % sections.size
        sfx.section()
        renderTabs()
        showSection(false)
    }

    private fun updateInfo() {
        val g = selectedGame()
        titleView.visibility = if (g == null) View.VISIBLE else View.GONE
        if (g == null) {
            titleView.text = when (currentSection()) {
                Section.FAVORITES -> "Nenhum favorito · aperte Ⓧ num jogo para marcar"
                Section.APPS -> "Nenhum app · Opções → Todos os apps → Adicionar aos APPS"
                else -> "Nenhum jogo"
            }
            sub.text = ""
            scheduleBackground()
            return
        }
        titleView.text = g.title
        sub.text = if (g.builtin != null) {
            "Jogo do XLauncher"
        } else if (g.pkg != null) {
            "Android"
        } else {
            "${g.platform?.label ?: g.section.label}   ·   ${g.platform?.let { emuLabel(it) } ?: ""}"
        }
        scheduleBackground()
    }

    // ---------- fundo

    private var bgShown: String? = null
    private var bgFrontIsA = true
    private val bgRunnable = Runnable { loadBackground() }

    private fun scheduleBackground() {
        main.removeCallbacks(bgRunnable)
        main.postDelayed(bgRunnable, 200)
    }

    private fun loadBackground() {
        val g = selectedGame()
        if (g == null) { showBg(null, null, 0f); return }
        val key = "b:" + g.id
        Images.get(key)?.let { showBg(key, it, 0.55f); return }
        val fb = fallbackBg(g)
        if (fb != null) showBg("f:" + g.id, fb, 0.5f) else showBg(null, null, 0f)
        if (g.file == null && g.section != Section.GAMES) return
        if (g.id in noBg || !pending.add(key)) return
        val online = prefs.onlineCovers
        val roots = romRoots
        bgNet.execute {
            val f = try {
                if (g.pkg != null) covers.resolveAppBackground(g, roots, online) else covers.resolveBackground(g, online)
            } catch (_: Throwable) { null }
            val b = f?.let { Images.decode(it, if (g.pkg != null) 1280 else 640) }
            main.post {
                pending.remove(key)
                if (b == null) { noBg.add(g.id); return@post }
                Images.put(key, b)
                if (selectedGame() === g) showBg(key, b, 0.55f)
            }
        }
    }

    /** Fundo provisório: capa (ou ícone do app) ampliada e desfocada. */
    private fun fallbackBg(g: Game): Bitmap? {
        val fk = "f:" + g.id
        Images.get(fk)?.let { return it }
        val src: Bitmap = if (g.pkg != null) {
            val d = icons[g.id] ?: return null
            val dd = d.constantState?.newDrawable()?.mutate() ?: return null
            val bmp = Bitmap.createBitmap(48, 48, Bitmap.Config.ARGB_8888)
            dd.setBounds(0, 0, 48, 48)
            dd.draw(Canvas(bmp))
            bmp
        } else {
            Images.get("c:" + g.id) ?: return null
        }
        return try {
            val small = Bitmap.createScaledBitmap(src, 20, (20f * src.height / src.width).toInt().coerceAtLeast(1), true)
            val out = Bitmap.createScaledBitmap(small, 320, (320f * small.height / small.width).toInt().coerceAtLeast(1), true)
            Images.put(fk, out)
            out
        } catch (_: Throwable) { null }
    }

    private fun showBg(id: String?, b: Bitmap?, alpha: Float) {
        if (id == bgShown) return
        bgShown = id
        val front = if (bgFrontIsA) bg else bg2
        val back = if (bgFrontIsA) bg2 else bg
        front.animate().cancel()
        back.animate().cancel()
        if (b == null) {
            front.animate().alpha(0f).setDuration(200).start()
            back.animate().alpha(0f).setDuration(200).start()
            return
        }
        back.setImageBitmap(b)
        back.alpha = 0f
        back.animate().alpha(alpha).setDuration(320).start()
        front.animate().alpha(0f).setDuration(320).start()
        bgFrontIsA = !bgFrontIsA
    }

    // ---------- brilho

    private fun setupBrightness() {
        val bar = findViewById<android.widget.SeekBar>(R.id.brightness)
        var v = GraphicsPrefs.brightness(this)
        if (v < 0f) {
            // começa no brilho atual do sistema
            val sys = try { Settings.System.getInt(contentResolver, Settings.System.SCREEN_BRIGHTNESS) } catch (_: Exception) { 128 }
            v = (sys / 255f).coerceIn(0.05f, 1f)
        }
        bar.progress = (v * 100).toInt()
        GraphicsPrefs.applyBrightness(this)
        bar.setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: android.widget.SeekBar?, progress: Int, fromUser: Boolean) {
                if (!fromUser) return
                val b = (progress.coerceAtLeast(3)) / 100f
                GraphicsPrefs.applyBrightness(this@MainActivity, b)
            }
            override fun onStartTrackingTouch(s: android.widget.SeekBar?) { }
            override fun onStopTrackingTouch(s: android.widget.SeekBar?) {
                val b = ((s?.progress ?: 50).coerceAtLeast(3)) / 100f
                GraphicsPrefs.setBrightness(this@MainActivity, b)
            }
        })
    }

    /** Toque e segure no card: opções sem precisar de controle. */
    fun onCardLongClick(p: Int) {
        if (p != adapter.selected) select(p)
        val g = adapter.items.getOrNull(p) ?: return
        sfx.open()
        val entries = ArrayList<Pair<String, () -> Unit>>()
        entries.add(Pair(if (g.file != null) "Jogar" else "Abrir", { launch(g) }))
        entries.add(Pair(if (isFavorite(g)) "Remover dos favoritos" else "★ Adicionar aos favoritos", { toggleFavorite() }))
        val pkg = g.pkg
        if (pkg != null && currentSection() == Section.APPS) entries.add(Pair("Remover dos APPS", {
            prefs.setInAppsTab(pkg, false); refreshApps { }
        }))
        if (g.builtin == null) entries.add(Pair(if (pkg != null) "Desinstalar" else "Apagar jogo", { deleteSelected() }))
        entries.add(Pair("Voltar", {}))
        menu(g.title, entries)
    }

    // ---------- tempo jogado

    private var romTimes: Map<String, Long> = emptyMap()
    private var appTimes: Map<String, Long> = emptyMap()
    private var usageAccess = false

    private fun refreshPlayTimes() {
        io.execute {
            val r = PlayTime.roms(this)
            val ok = PlayTime.hasUsageAccess(this)
            val a = if (ok) PlayTime.apps(this) else emptyMap()
            main.post {
                val changed = r != romTimes || a != appTimes || ok != usageAccess
                romTimes = r; appTimes = a; usageAccess = ok
                if (changed) adapter.notifyDataSetChanged()
                maybeAskUsage()
            }
        }
    }

    /** Texto do tempo jogado, ou null quando não se aplica (apps, ou Android sem permissão). */
    fun playTimeText(g: Game): String? {
        if (g.file != null || g.builtin != null) return PlayTime.format(romTimes[g.id] ?: 0L)
        val pkg = g.pkg ?: return null
        if (g.section != Section.GAMES || !usageAccess) return null
        return PlayTime.format(appTimes[pkg] ?: 0L)
    }

    private fun openUsageSettings() {
        try { startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) }
        catch (_: Exception) { try { startActivity(Intent(Settings.ACTION_SETTINGS)) } catch (_: Exception) { } }
    }

    /** Pede uma vez o "Acesso ao uso" (tempo dos jogos Android). */
    private fun maybeAskUsage() {
        if (usageAccess || prefs.askedUsage || !prefs.askedHome) return
        if (lastApps.first.isEmpty()) return
        prefs.askedUsage = true
        StyledMenu.show(this, "Tempo dos jogos Android", listOf(
            Pair("Permitir", { openUsageSettings() }),
            Pair("Agora não", {})
        ), onFocus = { sfx.move() }, message = "Para mostrar quanto tempo você jogou cada jogo Android, ative o XLauncher em \"Acesso ao uso\". Dá para fazer depois em Opções.")
    }

    fun onCardClick(p: Int) {
        if (p == adapter.selected) launchSelected() else select(p)
    }

    // ------------------------------------------------------------------ imagens

    // ---------- aba APPS: banner de TV ou fundo com a cor do app

    private val banners = HashMap<String, Drawable?>()
    private val brandColors = HashMap<String, Int>()

    fun bannerFor(g: Game): Drawable? {
        if (banners.containsKey(g.id)) return banners[g.id]
        val pkg = g.pkg ?: return null
        val act = g.activity
        val b = try {
            (if (act != null) packageManager.getActivityBanner(ComponentName(pkg, act)) else null)
                ?: packageManager.getApplicationBanner(pkg)
        } catch (_: Exception) { null }
        banners[g.id] = b
        return b
    }

    /** Cor dominante do ícone (por faixa de matiz), escurecida para fundo. */
    private fun brandColor(d: Drawable): Int {
        val n = 24
        val bmp = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888)
        val dd = d.constantState?.newDrawable()?.mutate() ?: d
        dd.setBounds(0, 0, n, n)
        dd.draw(Canvas(bmp))
        val weight = FloatArray(12)
        val r = FloatArray(12); val gr = FloatArray(12); val bl = FloatArray(12)
        val hsv = FloatArray(3)
        for (y in 0 until n) for (x in 0 until n) {
            val c = bmp.getPixel(x, y)
            if (android.graphics.Color.alpha(c) < 200) continue
            android.graphics.Color.colorToHSV(c, hsv)
            val w = hsv[1] * hsv[2]
            if (w < 0.15f) continue
            val k = ((hsv[0] / 30f).toInt()).coerceIn(0, 11)
            weight[k] += w
            r[k] += android.graphics.Color.red(c) * w; gr[k] += android.graphics.Color.green(c) * w; bl[k] += android.graphics.Color.blue(c) * w
        }
        bmp.recycle()
        val k = weight.indices.maxByOrNull { weight[it] } ?: 0
        if (weight[k] <= 0f) return 0xFF2A2D35.toInt()
        val c = android.graphics.Color.rgb((r[k] / weight[k]).toInt(), (gr[k] / weight[k]).toInt(), (bl[k] / weight[k]).toInt())
        android.graphics.Color.colorToHSV(c, hsv)
        hsv[2] = hsv[2].coerceAtMost(0.62f)
        return android.graphics.Color.HSVToColor(hsv)
    }

    fun brandBackground(g: Game): Drawable {
        val icon = icons[g.id]
        val c = brandColors[g.id] ?: icon?.let { brandColor(it).also { col -> brandColors[g.id] = col } } ?: 0xFF2A2D35.toInt()
        val hsv = FloatArray(3)
        android.graphics.Color.colorToHSV(c, hsv)
        hsv[2] *= 0.45f
        val dark = android.graphics.Color.HSVToColor(hsv)
        val gd = android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TL_BR, intArrayOf(c, dark))
        gd.cornerRadius = dp(10).toFloat()
        return gd
    }

    fun iconFor(g: Game): Drawable? {
        icons[g.id]?.let { return it }
        val pkg = g.pkg ?: return null
        val act = g.activity
        if (!pending.add("i:" + g.id)) return null
        io.execute {
            val d = try {
                if (act != null) packageManager.getActivityIcon(ComponentName(pkg, act))
                else packageManager.getApplicationIcon(pkg)
            } catch (_: Exception) {
                try { packageManager.getApplicationIcon(pkg) } catch (_: Exception) { null }
            }
            main.post {
                pending.remove("i:" + g.id)
                if (d != null) { icons[g.id] = d; onImageReady(g) }
            }
        }
        return null
    }

    fun coverFor(g: Game): android.graphics.Bitmap? {
        val key = "c:" + g.id
        Images.get(key)?.let { return it }
        if (g.builtin != null) {
            // capa embutida no APK
            val o = android.graphics.BitmapFactory.Options()
            o.inSampleSize = if (cardW in 1..360) 2 else 1
            o.inPreferredConfig = android.graphics.Bitmap.Config.RGB_565
            val res = if (g.builtin == "vigilia") R.drawable.cover_vigilia else R.drawable.cover_salto
            val b = try { android.graphics.BitmapFactory.decodeResource(resources, res, o) } catch (_: Throwable) { null }
            if (b != null) Images.put(key, b)
            return b
        }
        if (g.cover == null && g.coverState == 2) return null
        if (g.cover == null && g.coverState == 1 && !prefs.onlineCovers) return null
        if (g.pkg != null && g.section != Section.GAMES) return null
        if (!pending.add(key)) return null
        val roots = romRoots
        fun find(online: Boolean): File? =
            if (g.pkg != null) covers.resolveApp(g, roots, online) else covers.resolve(g, online)
        io.execute {
            val known = g.cover
            val f = known ?: find(false)
            if (f != null) {
                g.cover = f
                g.coverState = 2
                decodeAndNotify(g, f)
                pending.remove(key)
                return@execute
            }
            g.coverState = 1
            if (prefs.onlineCovers && (g.pkg != null || covers.supportsOnline(g))) {
                net.execute {
                    val f2 = try { find(true) } catch (_: Throwable) { null }
                    g.coverState = 2
                    if (f2 != null) { g.cover = f2; decodeAndNotify(g, f2) }
                    pending.remove(key)
                }
            } else {
                g.coverState = 2
                pending.remove(key)
            }
        }
        return null
    }

    private fun decodeAndNotify(g: Game, f: File) {
        // arte de app é paisagem e vai recortada no card: decodifica maior
        val b = Images.decode(f, if (g.pkg != null) cardH * 2 else cardW) ?: return
        Images.put("c:" + g.id, b)
        main.post { onImageReady(g) }
    }

    private fun onImageReady(g: Game) {
        val i = adapter.items.indexOf(g)
        if (i >= 0) adapter.notifyItemChanged(i)
        if (i == adapter.selected) updateInfo()
    }

    private fun resetCovers() {
        Images.clear()
        noBg.clear()
        bgShown = null
        for (g in allById.values) { g.cover = null; g.coverState = 0 }
        adapter.notifyDataSetChanged()
        updateInfo()
    }

    // ------------------------------------------------------------------ ações

    private fun launchSelected() {
        launch(selectedGame() ?: return)
    }

    private fun launch(g: Game) {
        sfx.launch()
        prefs.addRecent(g.id)
        try {
            if (g.builtin != null) {
                startActivity(Intent(this, com.atx.launcher.games.WebGameActivity::class.java)
                    .putExtra(com.atx.launcher.games.WebGameActivity.EXTRA_GAME, g.builtin))
            } else if (g.pkg != null) {
                val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
                if (g.activity != null) i.setClassName(g.pkg, g.activity) else i.setPackage(g.pkg)
                startActivity(i)
            } else {
                val pref = g.platform?.let { prefs.emu(it) } ?: "auto"
                if ((pref == "auto" || pref == INTERNAL) && EmulatorActivity.available(this)) {
                    EmulatorActivity.start(this, g)
                } else when (Emulators.launch(this, g, prefs)) {
                    Emulators.Result.OK -> { }
                    Emulators.Result.NO_EMULATOR -> noEmulator(g, "Nenhum emulador de PSP instalado")
                    Emulators.Result.FAILED -> noEmulator(g, "O emulador não abriu o jogo")
                }
            }
        } catch (e: Exception) {
            toast("Não foi possível abrir: ${e.message ?: "erro"}")
        }
        lastLoad = 0L // atualiza a lista ao voltar (recentes)
    }

    fun isFavorite(g: Game) = prefs.isFavorite(g.id)

    private fun toggleFavorite() {
        val g = selectedGame() ?: return
        val on = prefs.toggleFavorite(g.id)
        sfx.section()
        toast(if (on) "★ ${g.title} nos favoritos" else "${g.title} saiu dos favoritos")
        rebuild(null, null, null)
    }

    private fun toggleGameFlag() {
        val g = selectedGame() ?: return
        val pkg = g.pkg
        if (pkg == null) { toast("Jogos PSP saem da lista apagando ou movendo o arquivo"); return }
        val toGame = g.section != Section.GAMES
        prefs.markAsGame(pkg, toGame)
        toast(if (toGame) "${g.title} adicionado aos JOGOS" else "${g.title} removido dos JOGOS")
        reload(true)
    }

    private fun noEmulator(g: Game, why: String) {
        val entries = ArrayList<Pair<String, () -> Unit>>()
        entries.add(Pair("Instalar PPSSPP (Play Store)", { Emulators.openStore(this, "org.ppsspp.ppsspp") }))
        entries.add(Pair("Abrir com outro app…", {
            try { Emulators.openWith(this, g) } catch (_: Exception) { toast("Nenhum app abre esse arquivo") }
        }))
        entries.add(Pair("Voltar", {}))
        menu(why, entries)
    }

    // ---------- apagar / desinstalar

    private fun humanSize(b: Long): String = when {
        b >= 1L shl 30 -> String.format(Locale.ROOT, "%.1f GB", b / (1024.0 * 1024 * 1024))
        b >= 1L shl 20 -> String.format(Locale.ROOT, "%.0f MB", b / (1024.0 * 1024))
        else -> "${b / 1024} KB"
    }

    private fun deleteSelected() {
        val g = selectedGame() ?: return
        if (g.builtin != null) { toast("Jogo do XLauncher: não dá para apagar"); return }
        sfx.open()
        val entries = ArrayList<Pair<String, () -> Unit>>()
        entries.add(Pair("Não, voltar", {}))
        val pkg = g.pkg
        if (pkg != null) {
            entries.add(Pair("Sim, desinstalar", {
                lastLoad = 0L
                try { startActivity(Intent(Intent.ACTION_DELETE, Uri.parse("package:$pkg"))) }
                catch (_: Exception) { toast("Não foi possível abrir o desinstalador") }
            }))
            menu("Desinstalar ${g.title}?", entries)
            return
        }
        val f = g.file ?: return
        val dir = f.parentFile
        // pasta própria do jogo (nunca uma pasta raiz de ROMs)
        val folder = if (g.altName != null && dir != null && romRoots.none { it.absolutePath == dir.absolutePath }) dir else null
        if (folder != null) {
            val size = folder.walkTopDown().filter { it.isFile }.sumOf { it.length() }
            entries.add(Pair("Sim, apagar a pasta do jogo (${humanSize(size)})", { deleteRom(g, folder) }))
        } else {
            entries.add(Pair("Sim, apagar o arquivo (${humanSize(f.length())})", { deleteRom(g, f) }))
        }
        menu("Apagar ${g.title}?", entries)
    }

    private fun deleteRom(g: Game, target: File) {
        io.execute {
            val ok = try { if (target.isDirectory) target.deleteRecursively() else target.delete() } catch (_: Exception) { false }
            main.post {
                if (ok) {
                    toast("${g.title} apagado")
                    allById.remove(g.id)
                    Images.clear()
                } else {
                    toast("Não foi possível apagar. Verifique a permissão de arquivos.")
                }
                reload(true)
            }
        }
    }

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()

    // ------------------------------------------------------------------ opções

    /** Índice do último item escolhido num menu (para reabrir no mesmo lugar). */
    private var menuClicked = 0

    private fun menu(titleText: String, entries: List<Pair<String, () -> Unit>>, focus: Int = 0) {
        StyledMenu.show(this, titleText, entries, focus, onFocus = { sfx.move() }, onPick = { menuClicked = it })
    }

    private fun openSettings(focus: Int = 0) {
        val entries = ArrayList<Pair<String, () -> Unit>>()
        fun item(label: String, action: () -> Unit) { entries.add(Pair(label, action)) }

        item("Reler pastas de ROMs") { toast("Relendo pastas…"); reload(true) }
        item("Pastas de ROMs (${currentRoots().size})") { openFolders() }
        item("Diagnóstico da leitura") { showDiagnostics() }
        item("Todos os apps") { openAllApps() }
        item("Emulador PSP: ${emuPrefLabel(Platform.PSP)}") {
            val opts = emuOptions(Platform.PSP)
            val cur = opts.indexOf(prefs.emu(Platform.PSP))
            prefs.setEmu(Platform.PSP, opts[(cur + 1) % opts.size])
            updateInfo()
            openSettings(menuClicked)
        }
        item("Tela inicial: ${if (isDefaultHome()) "XLauncher ✓" else "outro app"}") { requestHome() }
        item("Sons: ${if (prefs.sounds) "ligado" else "desligado"}") {
            prefs.sounds = !prefs.sounds
            sfx.enabled = prefs.sounds
            renderTopMenu()
            openSettings(menuClicked)
        }
        item("Gráficos PSP: ${GraphicsPrefs.qualityNames[GraphicsPrefs.quality(this)]}") {
            val q = (GraphicsPrefs.quality(this) + 1) % GraphicsPrefs.qualityNames.size
            GraphicsPrefs.setQuality(this, q)
            if (q >= 2) toast("Pode pesar no desempenho")
            openSettings(menuClicked)
        }
        item("Filtro de tela: ${GraphicsPrefs.filterNames[GraphicsPrefs.filter(this)]}") {
            GraphicsPrefs.setFilter(this, (GraphicsPrefs.filter(this) + 1) % GraphicsPrefs.filterNames.size)
            openSettings(menuClicked)
        }
        item("Tempo dos jogos Android: ${if (PlayTime.hasUsageAccess(this)) "ativo" else "desativado"}") { openUsageSettings() }
        item("Capas online: ${if (prefs.onlineCovers) "ligado" else "desligado"}") {
            prefs.onlineCovers = !prefs.onlineCovers
            resetCovers()
            openSettings(menuClicked)
        }
        item("Baixar capas de novo (limpar cache)") {
            io.execute { covers.clearCache(); main.post { resetCovers(); toast("Cache de capas limpo") } }
        }
        if (!hasStorage()) item("Dar permissão de arquivos") {
            if (Build.VERSION.SDK_INT >= 30) openAllFilesSettings()
            else if (Build.VERSION.SDK_INT >= 23) requestPermissions(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE), 7)
        }
        item("Configurações do Android") {
            try { startActivity(Intent(Settings.ACTION_SETTINGS)) } catch (_: Exception) { }
        }
        menu("Opções", entries, focus)
    }

    // ---------- diagnóstico

    private fun showDiagnostics() {
        val st = Detect.Stats
        val sb = StringBuilder()
        sb.append("Permissão de arquivos: ").append(if (hasStorage()) "OK" else "NEGADA").append("\n\n")
        val roots = currentRoots()
        sb.append("Pastas lidas:\n")
        if (prefs.romFolders.isEmpty()) sb.append("(detecção automática)\n")
        if (roots.isEmpty()) sb.append("  nenhuma encontrada\n")
        for (r in roots) {
            val n = try { r.listFiles()?.size } catch (_: Exception) { null }
            sb.append("  ").append(r.absolutePath).append(" → ").append(n?.let { "$it itens" } ?: "sem acesso").append("\n")
        }
        for (p in prefs.romFolders) if (roots.none { it.absolutePath == p }) sb.append("  ").append(p).append(" → não existe\n")
        sb.append("\nSubpastas: ").append(st.dirs).append("   Arquivos: ").append(st.files).append("\n")
        sb.append("Jogos PSP aceitos: ").append(st.accepted).append("\n")
        val top = st.byExt.entries.sortedByDescending { it.value }.take(8).joinToString("  ") { ".${it.key}: ${it.value}" }
        if (top.isNotEmpty()) sb.append("Extensões: ").append(top).append("\n")
        val arch = ArrayList(st.archives)
        if (arch.isNotEmpty()) {
            sb.append("\nCompactados (extraia o ISO para jogar):\n")
            arch.take(10).forEach { sb.append("  ").append(it).append("\n") }
        }
        val rej = ArrayList(st.rejected)
        if (rej.isNotEmpty()) {
            sb.append("\nRecusados:\n")
            rej.take(10).forEach { sb.append("  ").append(it).append("\n") }
        }
        StyledMenu.show(this, "Diagnóstico", listOf(
            Pair("Reler pastas", { reload(true) }),
            Pair("Fechar", {})
        ), onFocus = { sfx.move() }, message = sb.toString().trim())
    }

    // ---------- pastas

    private fun openFolders() {
        val folders = currentRoots().map { it.absolutePath }
        val entries = ArrayList<Pair<String, () -> Unit>>()
        fun item(label: String, action: () -> Unit) { entries.add(Pair(label, action)) }
        item("+ Adicionar pasta") { pickFolder() }
        item("↻ Reler pastas agora") { toast("Relendo pastas…"); reload(true) }
        for (path in folders) {
            item("✕  $path") {
                StyledMenu.show(this, "Remover pasta?", listOf(
                    Pair("Não, voltar", { openFolders() }),
                    Pair("Sim, remover da lista", {
                        val list = currentRoots().map { it.absolutePath }.filter { it != path }
                        prefs.romFolders = list
                        if (list.isEmpty()) toast("Sem pastas: volta à detecção automática")
                        reload(true)
                        openFolders()
                    })
                ), onFocus = { sfx.move() }, message = "$path\n(os arquivos não são apagados)")
            }
        }
        menu("Pastas de ROMs", entries)
    }

    private fun addFolder(path: String) {
        val list = currentRoots().map { it.absolutePath }.toMutableList()
        if (path !in list) list.add(path)
        prefs.romFolders = list
        toast("Pasta adicionada: $path")
        reload(true)
    }

    private fun pickFolder() {
        try {
            @Suppress("DEPRECATION")
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), 42)
        } catch (_: Exception) {
            toast("Seletor de pastas indisponível")
        }
    }

    // ---------- emuladores

    private val INTERNAL = "Interno"

    private fun emuOptions(p: Platform): List<String> =
        listOf("auto") + (if (EmulatorActivity.available(this)) listOf(INTERNAL) else emptyList()) +
            Emulators.installed(this, p).map { it.name } + listOf("ask")

    /** Nome do emulador que vai abrir o jogo. */
    private fun emuLabel(p: Platform): String {
        val v = prefs.emu(p)
        if ((v == "auto" || v == INTERNAL) && EmulatorActivity.available(this)) return "Emulador interno"
        return Emulators.label(this, p, prefs)
    }

    private fun emuPrefLabel(p: Platform): String = when (val v = prefs.emu(p)) {
        "auto" -> "Automático (${emuLabel(p)})"
        INTERNAL -> "Emulador interno"
        "ask" -> "Perguntar sempre"
        else -> v
    }

    /** Lista de todos os apps: abrir, ou colocar/tirar das abas JOGOS e APPS. */
    private fun openAllApps(focus: Int = 0) {
        val all = (lastApps.first + lastApps.second).sortedBy { it.title.lowercase(Locale.ROOT) }
        val pinned = prefs.appsTab().toSet()
        val entries = ArrayList<Pair<String, () -> Unit>>()
        all.forEachIndexed { idx, g ->
            val pkg = g.pkg ?: return@forEachIndexed
            val inGames = g.section == Section.GAMES
            val inApps = pkg in pinned
            val where = when { inGames -> "JOGOS"; inApps -> "APPS"; else -> null }
            val action: () -> Unit = {
                val sub = ArrayList<Pair<String, () -> Unit>>()
                sub.add(Pair("Abrir", { launch(g) }))
                if (!inGames) sub.add(Pair("Adicionar aos JOGOS", {
                    prefs.setInAppsTab(pkg, false); prefs.markAsGame(pkg, true)
                    toast("${g.title} → JOGOS"); refreshApps { openAllApps(idx) }
                }))
                if (!inApps) sub.add(Pair("Adicionar aos APPS", {
                    prefs.markAsGame(pkg, false); prefs.setInAppsTab(pkg, true)
                    toast("${g.title} → APPS"); refreshApps { openAllApps(idx) }
                }))
                if (inGames) sub.add(Pair("Remover dos JOGOS", {
                    prefs.markAsGame(pkg, false); refreshApps { openAllApps(idx) }
                }))
                if (inApps) sub.add(Pair("Remover dos APPS", {
                    prefs.setInAppsTab(pkg, false); refreshApps { openAllApps(idx) }
                }))
                sub.add(Pair("Voltar", { openAllApps(idx) }))
                menu(g.title, sub)
            }
            entries.add(Pair(if (where != null) "${g.title.replace(": ", " - ")}: $where" else g.title.replace(": ", " - "), action))
        }
        menu("Todos os apps", entries, focus)
    }

    // ---------- tela inicial

    private fun isDefaultHome(): Boolean {
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        @Suppress("DEPRECATION")
        val r = packageManager.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY)
        return r?.activityInfo?.packageName == packageName
    }

    private fun maybeAskHome() {
        if (prefs.askedHome || !hasStorage() || isDefaultHome()) return
        prefs.askedHome = true
        StyledMenu.show(this, "Usar como tela inicial?", listOf(
            Pair("Sim", { requestHome() }),
            Pair("Agora não", {})
        ), onFocus = { sfx.move() }, message = "Ao desbloquear o celular ou apertar Início, os jogos aparecem direto. Dá para mudar depois em Opções → Tela inicial.")
    }

    private fun requestHome() {
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                val rm = getSystemService(RoleManager::class.java)
                if (rm != null && rm.isRoleAvailable(RoleManager.ROLE_HOME) && !rm.isRoleHeld(RoleManager.ROLE_HOME)) {
                    @Suppress("DEPRECATION")
                    startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_HOME), 43)
                    return
                }
            } catch (_: Exception) { }
        }
        openHomeSettings()
    }

    private fun openHomeSettings() {
        try { startActivity(Intent(Settings.ACTION_HOME_SETTINGS)) }
        catch (_: Exception) { try { startActivity(Intent(Settings.ACTION_SETTINGS)) } catch (_: Exception) { } }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 43) {
            // HyperOS/MIUI às vezes recusa o pedido direto: abre a tela de apps padrão.
            if (!isDefaultHome()) openHomeSettings() else toast("XLauncher é a tela inicial")
            return
        }
        if (requestCode != 42 || resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        try {
            val id = DocumentsContract.getTreeDocumentId(uri)
            val parts = id.split(":", limit = 2)
            val vol = parts[0]
            val rel = parts.getOrElse(1) { "" }
            @Suppress("DEPRECATION")
            val base = if (vol.equals("primary", true)) Environment.getExternalStorageDirectory().absolutePath else "/storage/$vol"
            addFolder(if (rel.isEmpty()) base else "$base/$rel")
        } catch (e: Exception) {
            toast("Pasta inválida")
        }
    }

    // ------------------------------------------------------------------ controle

    private val handledKeys = setOf(
        KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN,
        KeyEvent.KEYCODE_BUTTON_L1, KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_BUTTON_L2, KeyEvent.KEYCODE_BUTTON_R2,
        KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER,
        KeyEvent.KEYCODE_BUTTON_B, KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_BUTTON_X, KeyEvent.KEYCODE_BUTTON_Y,
        KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_BUTTON_SELECT, KeyEvent.KEYCODE_MENU
    )

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val code = event.keyCode
        if (code !in handledKeys) return super.dispatchKeyEvent(event)
        // Controle que manda o direcional como tecla: não ler também o eixo HAT (evita passo duplo)
        if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_DPAD_RIGHT ||
            code == KeyEvent.KEYCODE_DPAD_UP || code == KeyEvent.KEYCODE_DPAD_DOWN) dpadAsKeys = true
        if (event.action != KeyEvent.ACTION_DOWN) return true
        handleKey(code, event.repeatCount == 0)
        return true
    }

    private var dpadAsKeys = false

    // ---------- analógico e direcional (HAT) lidos direto, sem a conversão automática do Android

    private var hatX = 0
    private var hatY = 0
    private var stickX = 0
    private var repeatCode = 0
    private val repeater = object : Runnable {
        override fun run() {
            if (repeatCode == 0) return
            handleKey(repeatCode, false)
            main.postDelayed(this, 110)
        }
    }

    private fun dirPress(code: Int) {
        handleKey(code, true)
        main.removeCallbacks(repeater)
        if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_DPAD_RIGHT) {
            repeatCode = code
            main.postDelayed(repeater, 380)
        } else repeatCode = 0
    }

    private fun dirRelease() {
        repeatCode = 0
        main.removeCallbacks(repeater)
    }

    override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean {
        val joy = (ev.source and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK
        if (!joy || ev.action != MotionEvent.ACTION_MOVE) return super.dispatchGenericMotionEvent(ev)
        // Direcional digital reportado como eixo HAT
        val hx = ev.getAxisValue(MotionEvent.AXIS_HAT_X)
        val hy = ev.getAxisValue(MotionEvent.AXIS_HAT_Y)
        val nhx = if (hx > 0.5f) 1 else if (hx < -0.5f) -1 else 0
        val nhy = if (hy > 0.5f) 1 else if (hy < -0.5f) -1 else 0
        if (dpadAsKeys) { hatX = nhx; hatY = nhy }
        if (nhx != hatX) {
            hatX = nhx
            if (nhx != 0) dirPress(if (nhx > 0) KeyEvent.KEYCODE_DPAD_RIGHT else KeyEvent.KEYCODE_DPAD_LEFT) else dirRelease()
        }
        if (nhy != hatY) {
            hatY = nhy
            if (nhy != 0) dirPress(if (nhy > 0) KeyEvent.KEYCODE_DPAD_DOWN else KeyEvent.KEYCODE_DPAD_UP) else dirRelease()
        }
        // Analógico esquerdo: só para os lados, com inclinação firme (evita toques sem querer)
        val sx = ev.getAxisValue(MotionEvent.AXIS_X)
        val ns = when {
            sx > 0.75f -> 1
            sx < -0.75f -> -1
            kotlin.math.abs(sx) < 0.35f -> 0
            else -> stickX
        }
        if (ns != stickX) {
            stickX = ns
            if (ns != 0) dirPress(if (ns > 0) KeyEvent.KEYCODE_DPAD_RIGHT else KeyEvent.KEYCODE_DPAD_LEFT) else dirRelease()
        }
        return true
    }

    private fun handleKey(code: Int, first: Boolean) {
        if (topFocus >= 0) { topMenuKey(code, first); return }
        when (code) {
            KeyEvent.KEYCODE_DPAD_RIGHT -> moveSel(1)
            KeyEvent.KEYCODE_DPAD_LEFT -> moveSel(-1)
            KeyEvent.KEYCODE_BUTTON_R2 -> moveSel(8)
            KeyEvent.KEYCODE_BUTTON_L2 -> moveSel(-8)
            KeyEvent.KEYCODE_BUTTON_R1 -> if (first) switchSection(1)
            KeyEvent.KEYCODE_DPAD_UP -> if (first) setTopFocus(0)
            KeyEvent.KEYCODE_BUTTON_L1 -> if (first) switchSection(-1)
            KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_DPAD_CENTER,
            KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> if (first) launchSelected()
            KeyEvent.KEYCODE_BUTTON_X -> if (first) toggleFavorite()
            KeyEvent.KEYCODE_BUTTON_Y -> if (first) { toast("Atualizando…"); reload(true) }
            KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_BUTTON_SELECT,
            KeyEvent.KEYCODE_MENU -> if (first) { sfx.open(); openSettings() }
            KeyEvent.KEYCODE_BUTTON_B -> if (first) deleteSelected()
            else -> { } // Voltar: ignorado na tela inicial
        }
    }
}
