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

    /** content:// no Android 7+ (exigido por PPSSPP em Android 11+), file:// antes. */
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

    val bySection: Map<Section, List<Emu>> = mapOf(
        Section.PSP to listOf(
            Emu("PPSSPP", listOf("org.ppsspp.ppssppgold", "org.ppsspp.ppsspp")) { ctx, p, f ->
                view(ctx, p, "org.ppsspp.ppsspp.PpssppActivity", f)
            },
            retroArch("ppsspp")
        ),
        Section.PS1 to listOf(
            Emu("DuckStation", listOf("com.github.stenzek.duckstation")) { ctx, p, f ->
                main(p, "com.github.stenzek.duckstation.EmulationActivity")
                    .putExtra("bootPath", f.absolutePath)
                    .putExtra("resumeState", false)
            },
            Emu("ePSXe", listOf("com.epsxe.ePSXe")) { ctx, p, f ->
                main(p, "com.epsxe.ePSXe.ePSXe").putExtra("com.epsxe.ePSXe.isoName", f.absolutePath)
            },
            retroArch("pcsx_rearmed")
        ),
        Section.PS2 to listOf(
            Emu("NetherSX2 / AetherSX2", listOf("xyz.aethersx2.android")) { ctx, p, f ->
                main(p, "xyz.aethersx2.android.EmulationActivity").putExtra("bootPath", f.absolutePath)
            }
        ),
        Section.XBOX to emptyList()
    )

    fun isInstalled(ctx: Context, pkg: String): Boolean = try {
        ctx.packageManager.getPackageInfo(pkg, 0)
        true
    } catch (_: Exception) {
        false
    }

    private fun installedPkg(ctx: Context, e: Emu): String? = e.pkgs.firstOrNull { isInstalled(ctx, it) }

    fun installed(ctx: Context, sec: Section): List<Emu> =
        bySection[sec].orEmpty().filter { installedPkg(ctx, it) != null }

    /** Emulador que será usado para a seção; null = "Abrir com…". */
    fun choose(ctx: Context, sec: Section, prefs: Prefs): Pair<Emu, String>? {
        val pref = prefs.emu(sec)
        if (pref == "ask") return null
        val list = bySection[sec].orEmpty()
        if (pref != "auto") {
            list.firstOrNull { it.name == pref }?.let { e -> installedPkg(ctx, e)?.let { return e to it } }
        }
        for (e in list) installedPkg(ctx, e)?.let { return e to it }
        return null
    }

    fun label(ctx: Context, sec: Section, prefs: Prefs): String =
        choose(ctx, sec, prefs)?.first?.name ?: "Abrir com…"

    fun launch(act: Activity, g: Game, prefs: Prefs) {
        val f = g.file ?: return
        val c = choose(act, g.section, prefs)
        if (c != null) {
            try {
                act.startActivity(c.first.make(act, c.second, f).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return
            } catch (_: Exception) {
                // cai no seletor genérico
            }
        }
        val i = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uriFor(act, f), "application/octet-stream")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        act.startActivity(Intent.createChooser(i, "Abrir ${g.title} com…").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
