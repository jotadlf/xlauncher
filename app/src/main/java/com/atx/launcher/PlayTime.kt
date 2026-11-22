package com.atx.launcher

import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import android.os.Process

/** Tempo jogado: PSP contado pelo emulador; Android lido do "Acesso ao uso" do sistema. */
object PlayTime {

    @Suppress("DEPRECATION")
    private fun sp(c: Context): SharedPreferences = c.getSharedPreferences("playtime", Context.MODE_MULTI_PROCESS)

    fun add(c: Context, id: String, ms: Long) {
        if (ms <= 0) return
        val p = sp(c)
        p.edit().putLong(id, p.getLong(id, 0L) + ms).commit()
    }

    /** Tempos dos jogos PSP (id do jogo → ms). */
    fun roms(c: Context): Map<String, Long> =
        sp(c).all.mapNotNull { (k, v) -> (v as? Long)?.let { k to it } }.toMap()

    fun hasUsageAccess(c: Context): Boolean = try {
        val ops = c.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        checkOp(ops, c) == AppOpsManager.MODE_ALLOWED
    } catch (_: Exception) { false }

    @Suppress("DEPRECATION")
    private fun checkOp(ops: AppOpsManager, c: Context): Int =
        if (Build.VERSION.SDK_INT >= 29) ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.packageName)
        else ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.packageName)

    /** Tempo em primeiro plano de cada app nos últimos 2 anos (pacote → ms). */
    fun apps(c: Context): Map<String, Long> {
        if (!hasUsageAccess(c)) return emptyMap()
        return try {
            val usm = c.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
            val end = System.currentTimeMillis()
            val start = end - 2L * 365 * 24 * 3600 * 1000
            usm.queryAndAggregateUsageStats(start, end).mapValues { it.value.totalTimeInForeground }
        } catch (_: Exception) { emptyMap() }
    }

    fun format(ms: Long): String {
        val min = ms / 60_000L
        return when {
            ms <= 0L -> "Não jogado"
            min < 1 -> "< 1 min"
            min < 60 -> "$min min"
            min < 100 * 60 -> { val h = min / 60; val m = min % 60; if (m == 0L) "$h h" else "$h h $m min" }
            else -> "${min / 60} h"
        }
    }
}
