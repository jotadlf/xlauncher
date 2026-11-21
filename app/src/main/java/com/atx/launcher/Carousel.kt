package com.atx.launcher

import android.content.Context
import android.util.DisplayMetrics
import android.view.View
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.LinearSmoothScroller
import androidx.recyclerview.widget.RecyclerView
import kotlin.math.abs
import kotlin.math.min

/**
 * Carrossel horizontal: o card no centro fica em tamanho cheio,
 * os laterais diminuem e escurecem conforme se afastam.
 */
class CarouselLayoutManager(ctx: Context) : LinearLayoutManager(ctx, HORIZONTAL, false) {

    var minScale = 0.70f
    var minAlpha = 0.45f

    override fun onLayoutCompleted(state: RecyclerView.State?) {
        super.onLayoutCompleted(state)
        applyScale()
    }

    override fun scrollHorizontallyBy(dx: Int, recycler: RecyclerView.Recycler?, state: RecyclerView.State?): Int {
        val r = super.scrollHorizontallyBy(dx, recycler, state)
        applyScale()
        return r
    }

    fun applyScale() {
        val mid = width / 2f
        for (i in 0 until childCount) {
            val c = getChildAt(i) ?: continue
            val w = (getDecoratedRight(c) - getDecoratedLeft(c)).coerceAtLeast(1)
            val center = (getDecoratedLeft(c) + getDecoratedRight(c)) / 2f
            val d = min(1f, abs(mid - center) / w)
            val s = 1f - (1f - minScale) * d
            val card: View = c.findViewById(R.id.card) ?: c
            card.scaleX = s
            card.scaleY = s
            card.alpha = 1f - (1f - minAlpha) * d
        }
    }

    override fun smoothScrollToPosition(recyclerView: RecyclerView, state: RecyclerView.State?, position: Int) {
        val s = CenterScroller(recyclerView.context)
        s.targetPosition = position
        startSmoothScroll(s)
    }

    /** Posição do item mais próximo do centro. */
    fun centerPosition(): Int {
        val mid = width / 2f
        var best = RecyclerView.NO_POSITION
        var bestD = Float.MAX_VALUE
        for (i in 0 until childCount) {
            val c = getChildAt(i) ?: continue
            val center = (getDecoratedLeft(c) + getDecoratedRight(c)) / 2f
            val d = abs(mid - center)
            if (d < bestD) { bestD = d; best = getPosition(c) }
        }
        return best
    }
}

/** Rola até o item ficar exatamente no centro. */
class CenterScroller(ctx: Context) : LinearSmoothScroller(ctx) {
    override fun calculateDtToFit(viewStart: Int, viewEnd: Int, boxStart: Int, boxEnd: Int, snapPreference: Int): Int =
        (boxStart + (boxEnd - boxStart) / 2) - (viewStart + (viewEnd - viewStart) / 2)

    override fun calculateSpeedPerPixel(displayMetrics: DisplayMetrics): Float = 18f / displayMetrics.densityDpi
}
