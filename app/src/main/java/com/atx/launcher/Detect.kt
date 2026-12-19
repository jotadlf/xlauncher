package com.atx.launcher

import java.io.File
import java.io.RandomAccessFile
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/** Descobre o sistema de um arquivo (PSP confirmado pelo conteúdo; NES/SNES pela extensão, também dentro de .zip). */
object Detect {

    private val cache = ConcurrentHashMap<String, Boolean>()


    val allExts: Set<String> = Platform.values().flatMap { it.exts }.toSet()

    private fun byExt(e: String): Platform? = Platform.values().firstOrNull { e in it.exts }

    /** Estatísticas da última leitura (para o diagnóstico). */
    object Stats {
        val byExt = ConcurrentHashMap<String, Int>()
        val rejected = java.util.Collections.synchronizedList(ArrayList<String>())
        val archives = java.util.Collections.synchronizedList(ArrayList<String>())
        @Volatile var files = 0
        @Volatile var dirs = 0
        @Volatile var accepted = 0
        fun reset() { byExt.clear(); rejected.clear(); archives.clear(); files = 0; dirs = 0; accepted = 0 }
    }

    private val archiveExts = setOf("zip", "7z", "rar")

    /** Registra o arquivo e devolve o sistema se for jogo. */
    fun platform(f: File, hint: Platform?): Platform? {
        val e = f.extension.lowercase(Locale.ROOT)
        Stats.files++
        if (e.isNotEmpty()) Stats.byExt.merge(e, 1, Int::plus)
        if (e == "zip") {
            val p = zipPlatform(f)
            if (p != null) { Stats.accepted++; return p }
            if (Stats.archives.size < 50) Stats.archives.add(f.name)
            return null
        }
        if (e in archiveExts) { if (Stats.archives.size < 50) Stats.archives.add(f.name); return null }
        val p = byExt(e) ?: return null
        if (p != Platform.PSP) { Stats.accepted++; return p }
        // dentro de uma pasta "psp": aceita direto (comportamento da 1.4)
        val reason = if (hint == Platform.PSP) null else reject(f, e)
        if (reason != null) {
            if (Stats.rejected.size < 50) Stats.rejected.add("${f.name} ($reason)")
            return null
        }
        Stats.accepted++
        return Platform.PSP
    }

    private val zipCache = ConcurrentHashMap<String, String>()

    /** ZIP com uma ROM de NES/SNES dentro (até 16 MB): devolve o sistema. */
    private fun zipPlatform(f: File): Platform? {
        if (f.length() > 16L * 1024 * 1024) return null
        val key = f.absolutePath + "|" + f.length() + "|" + f.lastModified()
        zipCache[key]?.let { return if (it.isEmpty()) null else Platform.valueOf(it) }
        val p = try {
            java.util.zip.ZipFile(f).use { z ->
                z.entries().asSequence().filter { !it.isDirectory }
                    .mapNotNull { byExt(it.name.substringAfterLast('.', "").lowercase(Locale.ROOT)) }
                    .firstOrNull { it != Platform.PSP }
            }
        } catch (_: Throwable) { null }
        zipCache[key] = p?.name ?: ""
        return p
    }

    private fun reject(f: File, e: String): String? {
        if (f.length() < 64 * 1024) return "arquivo pequeno demais"
        if (e != "iso" && e != "pbp") return null
        val key = f.absolutePath + "|" + f.length() + "|" + f.lastModified()
        cache[key]?.let { return if (it) null else "não é PSP" }
        val why = try { if (e == "iso") otherIso(f) else otherPbp(f) } catch (_: Throwable) { null }
        cache[key] = why == null
        return why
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

    /** Devolve o sistema se o ISO for claramente de outro console; null = aceitar como PSP. */
    private fun otherIso(f: File): String? {
        RandomAccessFile(f, "r").use { raf ->
            val sig = "MICROSOFT*XBOX*MEDIA"
            for (off in longArrayOf(0x10000L, 0x18310000L, 0xFD90000L, 0x89D80000L, 0x2080000L)) {
                val b = readAt(raf, off, sig.length) ?: continue
                if (ascii(b, 0, sig.length) == sig) return "Xbox"
            }
            val pvd = readAt(raf, 0x8000, 2048) ?: return null
            if (ascii(pvd, 1, 5) != "CD001") return null
            if (ascii(pvd, 8, 32).trim().uppercase(Locale.ROOT).startsWith("PSP")) return null
            val lba = le32(pvd, 156 + 2)
            val size = le32(pvd, 156 + 10).coerceAtMost(64 * 1024L).toInt()
            val dir = readAt(raf, lba * 2048, size) ?: return null
            var i = 0
            while (i < dir.size) {
                val len = dir[i].toInt() and 0xFF
                if (len == 0) { i = (i / 2048 + 1) * 2048; continue }
                if (i + 33 > dir.size) break
                val n = dir[i + 32].toInt() and 0xFF
                if (i + 33 + n > dir.size) break
                val name = ascii(dir, i + 33, n).substringBefore(';').uppercase(Locale.ROOT)
                if (name == "PSP_GAME" || name == "UMD_DATA.BIN") return null
                if (name == "SYSTEM.CNF") {
                    val cl = le32(dir, i + 2)
                    val cs = le32(dir, i + 10).coerceAtMost(2048L).toInt()
                    val txt = readAt(raf, cl * 2048, cs)?.let { String(it, Charsets.US_ASCII).uppercase(Locale.ROOT) } ?: ""
                    if (txt.contains("BOOT2")) return "PS2"
                    if (txt.contains("BOOT")) return "PS1"
                }
                i += len
            }
        }
        return null
    }

    /** PBP de PS1 convertido = recusar. */
    private fun otherPbp(f: File): String? {
        RandomAccessFile(f, "r").use { raf ->
            val h = readAt(raf, 0, 0x28) ?: return null
            if (ascii(h, 1, 3) != "PBP") return null
            val b = readAt(raf, le32(h, 0x24), 10) ?: return null
            val s = ascii(b, 0, 10)
            if (s.startsWith("PSISOIMG") || s.startsWith("PSTITLEIMG")) return "PS1"
        }
        return null
    }
}
