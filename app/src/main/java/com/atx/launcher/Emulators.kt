package com.atx.launcher

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import androidx.core.content.FileProvider
import java.io.File

class Emu(
    val name: String,
    val pkgs: List<String>,
    /** Formas de abrir, tentadas em ordem. */
    val makes: List<(ctx: Context, pkg: String, f: File) -> Intent>
) {
    constructor(name: String, pkgs: List<String>, make: (ctx: Context, pkg: String, f: File) -> Intent) :
        this(name, pkgs, listOf(make))
}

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

    private val ppsspp = Emu(
        "PPSSPP",
        listOf("org.ppsspp.ppssppgold", "org.ppsspp.ppsspp", "org.ppsspp.ppssppvr", "org.ppsspp.ppsspplegacy"),
        listOf<(Context, String, File) -> Intent>(
            // 1) atividade principal com content://
            { ctx, p, f -> view(ctx, p, "org.ppsspp.ppsspp.PpssppActivity", f) },
            // 2) atividade principal com caminho file://
            { _, p, f ->
                Intent(Intent.ACTION_VIEW).setClassName(p, "org.ppsspp.ppsspp.PpssppActivity")
                    .setDataAndType(Uri.fromFile(f), "application/octet-stream")
            },
            // 3) qualquer atividade do pacote que aceite o arquivo
            { ctx, p, f ->
                Intent(Intent.ACTION_VIEW).setPackage(p)
                    .setDataAndType(uriFor(ctx, f), "application/octet-stream")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        )
    )
    private fun list(p: Platform): List<Emu> = when (p) {
        Platform.PSP -> listOf(ppsspp) + (p.core?.let { listOf(retroArch(it)) } ?: emptyList())
        Platform.NES, Platform.SNES -> p.core?.let { listOf(retroArch(it)) } ?: emptyList()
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

    /** Resultado: ok, sem emulador instalado, ou emulador instalado que não abriu. */
    enum class Result { OK, NO_EMULATOR, FAILED }

    fun launch(act: Activity, g: Game, prefs: Prefs): Result {
        val f = g.file ?: return Result.FAILED
        val p = g.platform ?: return Result.FAILED
        val list = candidates(act, p, prefs)
        if (list.isEmpty()) return if (prefs.emu(p) == "ask") { openWith(act, g); Result.OK } else Result.NO_EMULATOR
        for ((emu, pkg) in list) {
            for (make in emu.makes) {
                try {
                    act.startActivity(make(act, pkg, f).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    return Result.OK
                } catch (_: Exception) {
                    // tenta a próxima forma
                }
            }
        }
        return Result.FAILED
    }

    fun openWith(act: Activity, g: Game) {
        val f = g.file ?: return
        val i = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uriFor(act, f), "application/octet-stream")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        act.startActivity(Intent.createChooser(i, "Abrir ${g.title} com…").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun openStore(act: Activity, pkg: String) {
        try {
            act.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
            act.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$pkg")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}
