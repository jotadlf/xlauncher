package com.atx.launcher

import java.io.File
import java.io.RandomAccessFile
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.zip.ZipFile

/**
 * Descobre o sistema de uma ROM pelo conteúdo do arquivo,
 * para ROMs guardadas em pastas próprias (ROMs/Nome do Jogo/jogo.iso).
 */
object Detect {

    private const val MB = 1024L * 1024L
    private val cache = ConcurrentHashMap<String, Platform>()

    val allExts: Set<String> = Platform.values().flatMap { it.exts }.toSet()

    fun platform(f: File, hint: Platform?): Platform? {
        val e = f.extension.lowercase(Locale.ROOT)
        if (hint != null && e in hint.exts) return hint
        val key = f.absolutePath + "|" + f.length() + "|" + f.lastModified()
        cache[key]?.let { return it }
        val p = (try { detect(f, e) } catch (_: Throwable) { null }) ?: return null
        cache[key] = p
        return p
    }

    private fun detect(f: File, e: String): Platform? = when (e) {
        "iso" -> iso(f)
        "cso", "zso" -> Platform.PSP
        "pbp" -> pbp(f)
        "chd" -> if (f.length() > 750 * MB) Platform.PS2 else Platform.PS1
        "cue", "m3u", "img", "ecm", "mds", "ccd" -> Platform.PS1
        "bin" -> bin(f)
        "gz" -> Platform.PS2
        "xiso", "xex", "zar" -> Platform.XBOX
        "zip" -> zip(f)
        "7z" -> Platform.ARCADE
        else -> Platform.byUniqueExt[e]
    }

    // ---------- ISO 9660

    private fun le32(b: ByteArray, o: Int): Long =
        ((b[o].toLong() and 0xFF) or ((b[o + 1].toLong() and 0xFF) shl 8) or
            ((b[o + 2].toLong() and 0xFF) shl 16) or ((b[o + 3].toLong() and 0xFF) shl 24))

    private fun ascii(b: ByteArray, o: Int, n: Int): String =
        String(b, o, n, Charsets.US_ASCII)

    private class Entry(val name: String, val lba: Long, val size: Long, val isDir: Boolean)

    private fun readAt(raf: RandomAccessFile, pos: Long, len: Int): ByteArray? {
        if (pos < 0 || pos + len > raf.length()) return null
        val b = ByteArray(len)
        raf.seek(pos)
        raf.readFully(b)
        return b
    }

    private fun rootEntries(raf: RandomAccessFile, pvd: ByteArray): List<Entry> {
        val lba = le32(pvd, 156 + 2)
        val size = le32(pvd, 156 + 10).coerceAtMost(64 * 1024L).toInt()
        val dir = readAt(raf, lba * 2048, size) ?: return emptyList()
        val out = ArrayList<Entry>()
        var i = 0
        while (i < dir.size) {
            val len = dir[i].toInt() and 0xFF
            if (len == 0) { i = (i / 2048 + 1) * 2048; continue }
            if (i + 33 > dir.size) break
            val nameLen = dir[i + 32].toInt() and 0xFF
            if (i + 33 + nameLen > dir.size) break
            val name = ascii(dir, i + 33, nameLen).substringBefore(';').uppercase(Locale.ROOT)
            val flags = dir[i + 25].toInt()
            out.add(Entry(name, le32(dir, i + 2), le32(dir, i + 10), (flags and 2) != 0))
            i += len
        }
        return out
    }

    private fun iso(f: File): Platform {
        val big = f.length() > 750 * MB
        RandomAccessFile(f, "r").use { raf ->
            val pvd = readAt(raf, 0x8000, 2048)
            if (pvd != null && ascii(pvd, 1, 5) == "CD001") {
                val sys = ascii(pvd, 8, 32).trim().uppercase(Locale.ROOT)
                if (sys.startsWith("PSP")) return Platform.PSP
                val root = rootEntries(raf, pvd)
                if (root.any { it.isDir && it.name == "PSP_GAME" }) return Platform.PSP
                val cnf = root.firstOrNull { !it.isDir && it.name == "SYSTEM.CNF" }
                if (cnf != null) {
                    val txt = readAt(raf, cnf.lba * 2048, cnf.size.coerceAtMost(2048).toInt())
                        ?.let { String(it, Charsets.US_ASCII).uppercase(Locale.ROOT) } ?: ""
                    if (txt.contains("BOOT2")) return Platform.PS2
                    if (txt.contains("BOOT")) return Platform.PS1
                }
                if (root.any { it.name.endsWith(".XBE") }) return Platform.XBOX
            }
            // Xbox (XISO): assinatura em posições conhecidas
            val sig = "MICROSOFT*XBOX*MEDIA"
            for (off in longArrayOf(0x10000L, 0x18310000L, 0xFD90000L, 0x89D80000L, 0x2080000L)) {
                val b = readAt(raf, off, sig.length) ?: continue
                if (ascii(b, 0, sig.length) == sig) return Platform.XBOX
            }
        }
        return if (big) Platform.PS2 else Platform.PS1
    }

    // ---------- outros formatos

    /** EBOOT.PBP: PS1 convertido (PSISOIMG/PSTITLEIMG) ou jogo de PSP. */
    private fun pbp(f: File): Platform {
        RandomAccessFile(f, "r").use { raf ->
            val h = readAt(raf, 0, 0x28) ?: return Platform.PSP
            val psar = le32(h, 0x24)
            val b = readAt(raf, psar, 10) ?: return Platform.PSP
            val s = ascii(b, 0, 10)
            if (s.startsWith("PSISOIMG") || s.startsWith("PSTITLEIMG")) return Platform.PS1
        }
        return Platform.PSP
    }

    private fun bin(f: File): Platform {
        val len = f.length()
        if (len <= 64 * 1024) return Platform.ATARI
        RandomAccessFile(f, "r").use { raf ->
            if (len < 16 * MB) {
                return Platform.MD
            }
            // imagem de CD (setor bruto 2352): PS1 ou PS2 em CD
            val pvd = readAt(raf, 16L * 2352 + 24, 64)
            if (pvd != null && ascii(pvd, 1, 5) == "CD001" && len > 750 * MB) return Platform.PS2
        }
        return Platform.PS1
    }

    /** ZIP: decide pelo arquivo de dentro (nes, sfc, gba…); sem pista = Arcade. */
    private fun zip(f: File): Platform {
        try {
            ZipFile(f).use { z ->
                val en = z.entries()
                var n = 0
                while (en.hasMoreElements() && n < 50) {
                    val name = en.nextElement().name
                    val e = name.substringAfterLast('.', "").lowercase(Locale.ROOT)
                    val p = Platform.byUniqueExt[e]
                    if (p != null && p != Platform.PSP) return p
                    if (e == "bin" && name.lowercase(Locale.ROOT).let { it.endsWith(".a26.bin") }) return Platform.ATARI
                    n++
                }
            }
        } catch (_: Exception) { }
        return Platform.ARCADE
    }
}
