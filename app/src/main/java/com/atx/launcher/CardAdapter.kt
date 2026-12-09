package com.atx.launcher

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView

class CardAdapter(private val act: MainActivity) : RecyclerView.Adapter<CardAdapter.VH>() {

    var items: List<Game> = emptyList()
    var selected = 0
    /** Cards largos (16:9) da aba APPS. */
    var wide = false

    class VH(v: View) : RecyclerView.ViewHolder(v) {
        val card: FrameLayout = v.findViewById(R.id.card)
        val cover: ImageView = v.findViewById(R.id.cover)
        val icon: ImageView = v.findViewById(R.id.icon)
        val name: TextView = v.findViewById(R.id.name)
        val badge: TextView = v.findViewById(R.id.badge)
        val mini: ImageView = v.findViewById(R.id.mini)
        val top: TextView = v.findViewById(R.id.top)
        val fav: TextView = v.findViewById(R.id.fav)
        val time: TextView = v.findViewById(R.id.time)
    }

    override fun getItemCount() = items.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
        val v = LayoutInflater.from(parent.context).inflate(R.layout.item_card, parent, false)
        val h = VH(v)
        val tlp = h.top.layoutParams
        tlp.width = act.cardW
        h.top.layoutParams = tlp
        val lp = h.card.layoutParams
        lp.width = act.cardW
        lp.height = act.cardH
        h.card.layoutParams = lp
        h.card.clipToOutline = true
        h.top.typeface = Fonts.bold(v.context)
        h.top.textSize = 18f
        h.name.typeface = Fonts.semi(v.context)
        h.name.textSize = 14f
        h.badge.typeface = Fonts.bold(v.context)
        h.time.typeface = Fonts.semi(v.context)
        v.setOnClickListener {
            val p = h.bindingAdapterPosition
            if (p != RecyclerView.NO_POSITION) act.onCardClick(p)
        }
        v.setOnLongClickListener {
            val p = h.bindingAdapterPosition
            if (p != RecyclerView.NO_POSITION) act.onCardLongClick(p)
            true
        }
        return h
    }

    override fun onBindViewHolder(holder: VH, position: Int, payloads: MutableList<Any>) {
        if (payloads.isEmpty()) onBindViewHolder(holder, position) else applySelection(holder, position, true)
    }

    private fun size(v: View, w: Int, hgt: Int) {
        val lp = v.layoutParams
        if (lp.width != w || lp.height != hgt) { lp.width = w; lp.height = hgt; v.layoutParams = lp }
    }

    override fun onBindViewHolder(h: VH, position: Int) {
        val g = items[position]
        val cw = if (wide) act.wideW else act.cardW
        size(h.card, cw, if (wide) act.wideH else act.cardH)
        size(h.top, cw, h.top.layoutParams.height)
        val iconSize = if (wide) (act.wideH * 0.40f).toInt() else (64 * h.card.resources.displayMetrics.density).toInt()
        size(h.icon, iconSize, iconSize)
        h.card.setBackgroundResource(R.drawable.card_bg)
        h.top.text = g.title
        h.fav.visibility = if (act.isFavorite(g)) View.VISIBLE else View.GONE
        // tempo jogado: só jogos (PSP sempre; Android com "Acesso ao uso" liberado)
        val t = if (wide) null else act.playTimeText(g)
        h.time.text = t ?: ""
        h.time.visibility = if (t != null) View.VISIBLE else View.GONE
        val nlp = h.name.layoutParams as FrameLayout.LayoutParams
        val nb = if (t != null) (30 * h.card.resources.displayMetrics.density).toInt() else 0
        if (nlp.bottomMargin != nb) { nlp.bottomMargin = nb; h.name.layoutParams = nlp }
        applySelection(h, position, false)
        h.name.text = g.title
        if (wide && g.pkg != null) {
            h.badge.visibility = View.GONE
            h.mini.setImageDrawable(null)
            h.mini.visibility = View.GONE
            val banner = act.bannerFor(g)
            if (banner != null) {
                h.cover.scaleType = ImageView.ScaleType.CENTER_CROP
                h.cover.setImageDrawable(banner)
                h.cover.visibility = View.VISIBLE
                h.icon.setImageDrawable(null)
                h.icon.visibility = View.GONE
                h.name.visibility = View.GONE
            } else {
                h.card.background = act.brandBackground(g)
                h.cover.setImageDrawable(null)
                h.cover.visibility = View.GONE
                h.icon.setImageDrawable(act.iconFor(g))
                h.icon.visibility = View.VISIBLE
                h.name.visibility = View.VISIBLE
            }
        } else if (g.pkg != null) {
            h.badge.visibility = View.GONE
            val icon = act.iconFor(g)
            val art = act.coverFor(g)
            if (art != null) {
                h.cover.scaleType = ImageView.ScaleType.CENTER_CROP
                h.cover.setImageBitmap(art)
                h.cover.visibility = View.VISIBLE
                h.icon.setImageDrawable(null)
                h.icon.visibility = View.GONE
                h.mini.setImageDrawable(icon)
                h.mini.visibility = View.VISIBLE
                h.name.visibility = View.GONE
            } else {
                h.cover.setImageDrawable(null)
                h.cover.visibility = View.GONE
                h.mini.setImageDrawable(null)
                h.mini.visibility = View.GONE
                h.icon.visibility = View.VISIBLE
                h.icon.setImageDrawable(icon)
                h.name.visibility = View.VISIBLE
            }
        } else {
            h.mini.setImageDrawable(null)
            h.mini.visibility = View.GONE
            h.icon.setImageDrawable(null)
            h.icon.visibility = View.GONE
            h.cover.scaleType = if (g.platform?.crop == true || g.builtin != null) ImageView.ScaleType.CENTER_CROP else ImageView.ScaleType.FIT_CENTER
            val bmp = act.coverFor(g)
            if (bmp != null) {
                h.cover.setImageBitmap(bmp)
                h.cover.visibility = View.VISIBLE
                h.badge.visibility = View.GONE
                h.name.visibility = View.GONE
            } else {
                h.cover.setImageDrawable(null)
                h.cover.visibility = View.GONE
                h.badge.text = g.platform?.label ?: g.section.label
                h.badge.visibility = View.VISIBLE
                h.name.visibility = View.VISIBLE
            }
        }
    }

    private fun applySelection(h: VH, position: Int, animate: Boolean) {
        val sel = position == selected
        h.card.isSelected = sel
        h.top.animate().cancel()
        if (sel) {
            h.top.visibility = View.VISIBLE
            if (animate) { h.top.alpha = 0f; h.top.animate().alpha(1f).setDuration(180).start() } else h.top.alpha = 1f
        } else {
            h.top.visibility = View.INVISIBLE
        }
    }
}
