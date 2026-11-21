package com.atx.launcher

import java.io.File
import java.io.RandomAccessFile
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/** Confirma se um arquivo é jogo de PSP pelo conteúdo. */
object Detect {

    private val cache = ConcurrentHashMap<String, Boolean>()

    val allExts: Set<String> = Platform.PSP.exts

    fun platform(f: File, hint: Platform?): Platform? {
        val e = f.extension.lowercase(Locale.ROOT)
        if (e !in allExts) return null
        if (e == "cso" || e == "zso") return Platform.PSP
        // CHD só dentro de pasta "psp" (o formato não diz o sistema facilmente)
        if (e == "chd") return if (hint == Platform.PSP) Platform.PSP else null
        val key = f.absolutePath + "|" + f.length() + "|" + f.lastModified()
        val ok = cache[key] ?: (try { if (e == "iso") isPspIso(f) else isPspPbp(f) } catch (_: Throwable) { false })
            .also { cache[key] = it }
        return if (ok) Platform.PSP else null
    }

    private fun le32(b: ByteArray, o: Int): Long =
        ((b[o].toLong() and 0xFF) or ((b[o + 1].toLong() and 0xFF) shl 8) or
            ((b[o + 2].toLong() and 0xFF) shl 16) or ((b[o + 3].toLong() and 0xFF) shl 24))

    private fun ascii(b: ByteArray, o: Int, n: Int) = String(b, o, n, Charsets.US_ASCII)

    private fun readAt(raf: RandomAccessFile, pos: Long, len: Int): ByteArray? {
        if (pos < 0 || pos + len > raf.length()) return null
        val b = ByteArray(len)
        raf.seek(pos)
        raf.readFully(b)
        return b
    }

    /** ISO de PSP: identificador "PSP GAME" ou pasta PSP_GAME na raiz. */
    private fun isPspIso(f: File): Boolean {
        RandomAccessFile(f, "r").use { raf ->
            val pvd = readAt(raf, 0x8000, 2048) ?: return false
            if (ascii(pvd, 1, 5) != "CD001") return false
            if (ascii(pvd, 8, 32).trim().uppercase(Locale.ROOT).startsWith("PSP")) return true
            val lba = le32(pvd, 156 + 2)
            val size = le32(pvd, 156 + 10).coerceAtMost(64 * 1024L).toInt()
            val dir = readAt(raf, lba * 2048, size) ?: return false
            var i = 0
            while (i < dir.size) {
                val len = dir[i].toInt() and 0xFF
                if (len == 0) { i = (i / 2048 + 1) * 2048; continue }
                if (i + 33 > dir.size) break
                val n = dir[i + 32].toInt() and 0xFF
                if (i + 33 + n > dir.size) break
                if (ascii(dir, i + 33, n).substringBefore(';').uppercase(Locale.ROOT) == "PSP_GAME") return true
                i += len
            }
        }
        return false
    }

    /** EBOOT.PBP de PSP (exclui PS1 convertido). */
    private fun isPspPbp(f: File): Boolean {
        RandomAccessFile(f, "r").use { raf ->
            val h = readAt(raf, 0, 0x28) ?: return false
            if (ascii(h, 1, 3) != "PBP") return false
            val b = readAt(raf, le32(h, 0x24), 10) ?: return true
            val s = ascii(b, 0, 10)
            if (s.startsWith("PSISOIMG") || s.startsWith("PSTITLEIMG")) return false
        }
        return true
    }
}
