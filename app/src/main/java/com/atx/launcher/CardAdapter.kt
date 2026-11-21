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

    class VH(v: View) : RecyclerView.ViewHolder(v) {
        val card: FrameLayout = v.findViewById(R.id.card)
        val cover: ImageView = v.findViewById(R.id.cover)
        val icon: ImageView = v.findViewById(R.id.icon)
        val name: TextView = v.findViewById(R.id.name)
        val badge: TextView = v.findViewById(R.id.badge)
    }

    override fun getItemCount() = items.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
        val v = LayoutInflater.from(parent.context).inflate(R.layout.item_card, parent, false)
        val h = VH(v)
        val lp = h.card.layoutParams
        lp.width = act.cardW
        lp.height = act.cardH
        h.card.layoutParams = lp
        h.card.clipToOutline = true
        v.setOnClickListener {
            val p = h.bindingAdapterPosition
            if (p != RecyclerView.NO_POSITION) act.onCardClick(p)
        }
        return h
    }

    override fun onBindViewHolder(holder: VH, position: Int, payloads: MutableList<Any>) {
        if (payloads.isEmpty()) onBindViewHolder(holder, position) else applySelection(holder, position, true)
    }

    override fun onBindViewHolder(h: VH, position: Int) {
        val g = items[position]
        applySelection(h, position, false)
        h.name.text = g.title
        if (g.pkg != null) {
            h.cover.setImageDrawable(null)
            h.cover.visibility = View.GONE
            h.badge.visibility = View.GONE
            h.icon.visibility = View.VISIBLE
            h.icon.setImageDrawable(act.iconFor(g))
            h.name.visibility = View.VISIBLE
        } else {
            h.icon.setImageDrawable(null)
            h.icon.visibility = View.GONE
            h.cover.scaleType = if (g.section == Section.PS1) ImageView.ScaleType.FIT_CENTER else ImageView.ScaleType.CENTER_CROP
            val bmp = act.coverFor(g)
            if (bmp != null) {
                h.cover.setImageBitmap(bmp)
                h.cover.visibility = View.VISIBLE
                h.badge.visibility = View.GONE
                h.name.visibility = View.GONE
            } else {
                h.cover.setImageDrawable(null)
                h.cover.visibility = View.GONE
                h.badge.text = g.section.label
                h.badge.visibility = View.VISIBLE
                h.name.visibility = View.VISIBLE
            }
        }
    }

    private fun applySelection(h: VH, position: Int, animate: Boolean) {
        val sel = position == selected
        val scale = if (sel) 1.12f else 0.92f
        val alpha = if (sel) 1f else 0.5f
        h.card.isSelected = sel
        if (animate) {
            h.card.animate().scaleX(scale).scaleY(scale).alpha(alpha).setDuration(120).start()
        } else {
            h.card.animate().cancel()
            h.card.scaleX = scale
            h.card.scaleY = scale
            h.card.alpha = alpha
        }
    }
}
