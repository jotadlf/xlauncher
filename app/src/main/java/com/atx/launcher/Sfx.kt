package com.atx.launcher

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.SystemClock

/** Efeitos sonoros curtos da navegação. */
class Sfx(ctx: Context) {
    private val pool: SoundPool = SoundPool.Builder()
        .setMaxStreams(4)
        .setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_GAME)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        )
        .build()

    private val sMove = pool.load(ctx, R.raw.sfx_move, 1)
    private val sSection = pool.load(ctx, R.raw.sfx_section, 1)
    private val sLaunch = pool.load(ctx, R.raw.sfx_launch, 1)
    private val sOpen = pool.load(ctx, R.raw.sfx_open, 1)

    var enabled = true
    private var lastMove = 0L

    fun move() {
        val now = SystemClock.uptimeMillis()
        if (now - lastMove < 45) return
        lastMove = now
        play(sMove, 0.55f)
    }

    fun section() = play(sSection, 0.6f)
    fun launch() = play(sLaunch, 0.8f)
    fun open() = play(sOpen, 0.6f)

    private fun play(id: Int, v: Float) {
        if (enabled && id != 0) pool.play(id, v, v, 1, 0, 1f)
    }

    fun release() = pool.release()
}
