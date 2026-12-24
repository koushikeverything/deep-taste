/* Taste motion: plays a site's kind of motion from the --taste-* tokens. Plain script, no build, no network, works from file://.
   Copy it beside a page, then: <script src="motion.js" defer></script>

   data-motion="load"      plays when the page opens        data-motion="reveal"    plays when it comes into view
   data-motion="marquee"   runs on without end              data-motion="parallax"  drifts against the scroll
   data-motion="count"     counts up to the number in it    data-motion="header"    gets data-scrolled and data-hidden to style
   data-motion-role="reveal-2"   which tokens to use: --taste-time-<role>, -ease-, -step-, -y-, -x-, -scale-, -turn-, -blur-, -clip-,
                                 -opacity-, -speed- (px a second, below 0 to the left), -rate-. Default: the value of data-motion
   data-motion-parts="children"  its children one after the other, or "words", "letters"; default: itself
   data-motion-delay="200"       ms to wait first           data-motion-at="0.85"      how far down the screen a reveal begins

   In a canvas piece: taste.setup('id', (root) => tasteMotion(root, { replay: 3000 })), which rests, then plays again and again.
   Everything stands still, at its end, when the reader asks for reduced motion. Without this script everything is simply there. */
;(() => {
  'use strict'
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  const tasteMotion = (root = document, { replay = 0 } = {}) => {
    const off = [], on = (t, e, f) => { t.addEventListener(e, f, { passive: true }); off.push(() => t.removeEventListener(e, f)) }
    if (calm()) return () => {}
    const read = (el) => {
      const role = el.dataset.motionRole || el.dataset.motion, css = getComputedStyle(el)
      const raw = (k) => css.getPropertyValue(`--taste-${k}-${role}`).trim()
      const n = (k, d) => { const v = raw(k), x = parseFloat(v); return Number.isFinite(x) ? (/[^m]s$/.test(v) ? x * 1000 : x) : d }
      return { time: n('time', 600), step: n('step', 0), ease: raw('ease') || 'ease-out', x: n('x', 0), y: n('y', 0), scale: n('scale', 1), turn: n('turn', 0), blur: n('blur', 0), clip: n('clip', 0), opacity: n('opacity', 1), speed: n('speed', 40), rate: n('rate', 0) }
    }
    // words and letters become spans of their own; the text is still read as one by a screen reader
    const split = (el, by) => {
      if (el.dataset.motionSplit) return [...el.querySelectorAll('[data-motion-part]')]
      el.dataset.motionSplit = by
      const parts = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), texts = []
      const whole = el.textContent.trim()
      while (walk.nextNode()) texts.push(walk.currentNode)
      for (const t of texts) {
        const bits = by === 'letters' ? [...t.data] : t.data.split(/(\s+)/), box = document.createDocumentFragment()
        for (const b of bits) {
          if (!b.trim()) { box.append(b); continue }
          const s = document.createElement('span')
          s.dataset.motionPart = ''; s.style.display = 'inline-block'; s.textContent = b
          s.setAttribute('aria-hidden', 'true')
          box.append(s); parts.push(s)
        }
        t.replaceWith(box)
      }
      if (/^H[1-6]$/.test(el.tagName)) el.setAttribute('aria-label', whole)
      else { const r = document.createElement('span'); r.textContent = whole; r.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)'; el.prepend(r) }
      return parts
    }
    const partsOf = (el) => (el.dataset.motionParts === 'children' ? [...el.children] : /^(words|letters)$/.test(el.dataset.motionParts) ? split(el, el.dataset.motionParts) : [el])
    const from = (v) => {
      const f = {}, t = {}
      const move = [v.x || v.y ? `translate(${v.x}px, ${v.y}px)` : '', v.scale !== 1 ? `scale(${v.scale})` : '', v.turn ? `rotate(${v.turn}deg)` : ''].filter(Boolean).join(' ')
      if (move) { f.transform = move; t.transform = 'none' }
      if (v.opacity !== 1) { f.opacity = v.opacity; t.opacity = 1 }
      if (v.blur) { f.filter = `blur(${v.blur}px)`; t.filter = 'blur(0)' }
      if (v.clip) { f.clipPath = `inset(0 0 ${v.clip}% 0)`; t.clipPath = 'inset(0)' }
      return [f, t]
    }
    const play = (el) => {
      const v = read(el), wait = +el.dataset.motionDelay || 0
      return partsOf(el).map((p, i) => p.animate(from(v), { duration: v.time, delay: wait + i * v.step, easing: v.ease, fill: 'backwards' }))
    }
    const count = (el) => {
      const end = (el.dataset.motionTo ??= el.textContent), m = end.match(/[\d,]*\.?\d+/)
      if (!m) return
      const to = parseFloat(m[0].replace(/,/g, '')), places = (m[0].split('.')[1] || '').length, v = read(el), t0 = performance.now()
      const step = (t) => {
        const p = Math.min(1, Math.max(0, (t - t0) / v.time)), at = to * (1 - (1 - p) ** 3)
        el.textContent = p === 1 ? end : end.replace(m[0], at.toLocaleString('en', { minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: m[0].includes(',') }))
        if (p < 1 && el.isConnected) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }
    const all = [...root.querySelectorAll('[data-motion]')], of = (k) => all.filter((e) => e.dataset.motion === k)

    for (const el of of('marquee')) {
      // its content twice, moved by the width of one
      const v = read(el), track = document.createElement('div'), one = document.createElement('div')
      const gap = getComputedStyle(el).columnGap, space = gap === 'normal' ? '0px' : gap
      track.style.cssText = 'display:flex;width:max-content'
      one.style.cssText = `display:flex;flex:none;align-items:center;gap:${space};padding-right:${space}`
      one.append(...el.childNodes)
      track.append(one); el.append(track); el.style.overflow = 'hidden'
      const w = one.getBoundingClientRect().width / (el.getBoundingClientRect().width / el.offsetWidth || 1)
      if (!w || !v.speed) continue
      for (let i = 0; i < Math.min(20, Math.ceil(el.offsetWidth / w)); i++) { const c = one.cloneNode(true); c.setAttribute('aria-hidden', 'true'); c.inert = true; track.append(c) }
      const ends = ['translateX(0)', `translateX(${-w}px)`]
      const a = track.animate({ transform: v.speed < 0 ? ends : ends.reverse() }, { duration: (w / Math.abs(v.speed)) * 1000, iterations: Infinity })
      off.push(() => a.cancel())
    }

    const drift = of('parallax').map((el) => ({ el, rate: read(el).rate }))
    const showing = [...of('load'), ...of('reveal')]
    if (replay) {
      // a canvas has no scroll: rest at the end, then play it all again
      const again = () => { showing.forEach(play); of('count').forEach(count) }
      const t = setInterval(again, replay)
      off.push(() => clearInterval(t))
      for (const d of drift) { const a = d.el.animate({ transform: [`translateY(${-160 * d.rate}px)`, `translateY(${160 * d.rate}px)`] }, { duration: replay, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }); off.push(() => a.cancel()) }
      return () => off.forEach((f) => f())
    }

    of('load').forEach(play)
    for (const el of [...of('reveal'), ...of('count')]) {
      const at = Math.min(1, Math.max(0.1, +el.dataset.motionAt || 0.9))
      // paused on its first frame until it is in view
      const held = el.dataset.motion === 'reveal' ? play(el) : []
      held.forEach((a) => a.pause())
      const io = new IntersectionObserver((seen) => { if (!seen.some((s) => s.isIntersecting || s.boundingClientRect.bottom < 0)) return; io.disconnect(); if (held.length) held.forEach((a) => a.play()); else count(el) }, { rootMargin: `0px 0px ${-Math.round((1 - at) * 100)}% 0px` })
      io.observe(el)
      off.push(() => { io.disconnect(); held.forEach((a) => a.cancel()) })
    }
    if (drift.length) {
      const move = () => { for (const d of drift) { const r = d.el.parentElement.getBoundingClientRect(); d.el.style.transform = `translateY(${((innerHeight / 2 - r.top - r.height / 2) * d.rate).toFixed(1)}px)` } }
      on(window, 'scroll', move); on(window, 'resize', move); move()
    }
    for (const el of of('header')) {
      let last = scrollY
      on(window, 'scroll', () => { const y = scrollY; el.toggleAttribute('data-scrolled', y > 8); if (Math.abs(y - last) > 6) { el.toggleAttribute('data-hidden', y > last && y > 120); last = y } })
    }
    return () => off.forEach((f) => f())
  }
  window.tasteMotion = tasteMotion
  const start = () => tasteMotion(document)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()
