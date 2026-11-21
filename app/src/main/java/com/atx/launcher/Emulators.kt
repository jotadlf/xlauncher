package com.atx.launcher

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import androidx.core.content.FileProvider
import java.io.File

class Emu(val name: String, val pkgs: List<String>, val make: (ctx: Context, pkg: String, f: File) -> Intent)

object Emulators {

    /** content:// no Android 7+ (exigido por PPSSPP/EX+ em Android 11+), file:// antes. */
    fun uriFor(ctx: Context, f: File): Uri =
        if (Build.VERSION.SDK_INT >= 24) {
            try { FileProvider.getUriForFile(ctx, ctx.packageName + ".files", f) } catch (_: Exception) { Uri.fromFile(f) }
        } else Uri.fromFile(f)

    private fun view(ctx: Context, pkg: String, cls: String, f: File): Intent =
        Intent(Intent.ACTION_VIEW).setClassName(pkg, cls)
            .setDataAndType(uriFor(ctx, f), "application/octet-stream")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

    private fun main(pkg: String, cls: String): Intent =
        Intent(Intent.ACTION_MAIN).setClassName(pkg, cls)

    /** Emuladores EX+ (NES.emu, Snes9x EX+, GBA.emu, MD.emu…). */
    private fun explus(name: String, pkg: String) = Emu(name, listOf(pkg)) { ctx, p, f ->
        view(ctx, p, "com.imagine.BaseActivity", f)
    }

    private fun retroArch(core: String) = Emu(
        "RetroArch",
        listOf("com.retroarch.aarch64", "com.retroarch", "com.retroarch.ra32")
    ) { _, pkg, f ->
        @Suppress("DEPRECATION")
        val ext = Environment.getExternalStorageDirectory().absolutePath
        main(pkg, "com.retroarch.browser.retroactivity.RetroActivityFuture")
            .putExtra("ROM", f.absolutePath)
            .putExtra("LIBRETRO", "/data/data/$pkg/cores/${core}_libretro_android.so")
            .putExtra("CONFIGFILE", "$ext/Android/data/$pkg/files/retroarch.cfg")
            .putExtra("QUITFOCUS", "")
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK)
    }

    private val ppsspp = Emu("PPSSPP", listOf("org.ppsspp.ppssppgold", "org.ppsspp.ppsspp")) { ctx, p, f ->
        view(ctx, p, "org.ppsspp.ppsspp.PpssppActivity", f)
    }
    private val duck = Emu("DuckStation", listOf("com.github.stenzek.duckstation")) { _, p, f ->
        main(p, "com.github.stenzek.duckstation.EmulationActivity")
            .putExtra("bootPath", f.absolutePath)
            .putExtra("resumeState", false)
    }
    private val epsxe = Emu("ePSXe", listOf("com.epsxe.ePSXe")) { _, p, f ->
        main(p, "com.epsxe.ePSXe.ePSXe").putExtra("com.epsxe.ePSXe.isoName", f.absolutePath)
    }
    private val nether = Emu("NetherSX2 / AetherSX2", listOf("xyz.aethersx2.android")) { _, p, f ->
        main(p, "xyz.aethersx2.android.EmulationActivity").putExtra("bootPath", f.absolutePath)
    }
    private val myBoy = Emu("My Boy!", listOf("com.fastemulator.gba", "com.fastemulator.gbafree")) { ctx, p, f ->
        view(ctx, p, "com.fastemulator.gba.EmulatorActivity", f)
    }
    private val mupen = Emu("Mupen64Plus FZ", listOf("org.mupen64plusae.v3.fzurita", "org.mupen64plusae.v3.fzurita.pro")) { ctx, p, f ->
        view(ctx, p, "paulscode.android.mupen64plusae.SplashActivity", f)
    }
    private val drastic = Emu("DraStic", listOf("com.dsemu.drastic")) { _, p, f ->
        main(p, "com.dsemu.drastic.DraSticActivity").putExtra("GAMEPATH", f.absolutePath)
    }

    private fun list(p: Platform): List<Emu> {
        val ra = p.core?.let { listOf(retroArch(it)) } ?: emptyList()
        return when (p) {
            Platform.PSP -> listOf(ppsspp) + ra
            Platform.PS1 -> listOf(duck, epsxe) + ra
            Platform.PS2 -> listOf(nether)
            Platform.XBOX -> emptyList()
            Platform.NES -> listOf(explus("NES.emu", "com.explusalpha.NesEmu")) + ra
            Platform.SNES -> listOf(explus("Snes9x EX+", "com.explusalpha.Snes9xPlus")) + ra
            Platform.N64 -> listOf(mupen) + ra
            Platform.GB, Platform.GBC -> listOf(explus("GBC.emu", "com.explusalpha.GbcEmu")) + ra
            Platform.GBA -> listOf(myBoy, explus("GBA.emu", "com.explusalpha.GbaEmu")) + ra
            Platform.NDS -> listOf(drastic) + ra
            Platform.MD, Platform.SMS, Platform.GG -> listOf(explus("MD.emu", "com.explusalpha.MdEmu")) + ra
            Platform.ARCADE -> listOf(explus("NEO.emu", "com.explusalpha.NeoEmu")) + ra
            Platform.ATARI -> listOf(explus("2600.emu", "com.explusalpha.A2600Emu")) + ra
        }
    }

    private val cache = HashMap<Platform, List<Emu>>()
    fun forPlatform(p: Platform): List<Emu> = synchronized(cache) { cache.getOrPut(p) { list(p) } }

    fun isInstalled(ctx: Context, pkg: String): Boolean = try {
        ctx.packageManager.getPackageInfo(pkg, 0)
        true
    } catch (_: Exception) {
        false
    }

    private fun installedPkg(ctx: Context, e: Emu): String? = e.pkgs.firstOrNull { isInstalled(ctx, it) }

    fun installed(ctx: Context, p: Platform): List<Emu> = forPlatform(p).filter { installedPkg(ctx, it) != null }

    /** Emuladores instalados em ordem de tentativa. Vazio = "Abrir com…". */
    private fun candidates(ctx: Context, p: Platform, prefs: Prefs): List<Pair<Emu, String>> {
        val pref = prefs.emu(p)
        if (pref == "ask") return emptyList()
        val all = forPlatform(p).mapNotNull { e -> installedPkg(ctx, e)?.let { e to it } }
        val first = all.filter { it.first.name == pref }
        return first + all.filter { it.first.name != pref }
    }

    fun label(ctx: Context, p: Platform, prefs: Prefs): String =
        candidates(ctx, p, prefs).firstOrNull()?.first?.name ?: "Abrir com…"

    fun launch(act: Activity, g: Game, prefs: Prefs) {
        val f = g.file ?: return
        val p = g.platform ?: return
        for ((emu, pkg) in candidates(act, p, prefs)) {
            try {
                act.startActivity(emu.make(act, pkg, f).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return
            } catch (_: Exception) {
                // tenta o próximo
            }
        }
        val i = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uriFor(act, f), "application/octet-stream")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        act.startActivity(Intent.createChooser(i, "Abrir ${g.title} com…").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
