/* Taste motion: plays a site's kind of motion from the --taste-* tokens. Plain script, no build, no network, works from file://.
   Copy it beside a page, then: <script src="motion.js" defer></script>

   data-motion="load"      plays when the page opens        data-motion="reveal"    plays when it comes into view
   data-motion="marquee"   runs on without end              data-motion="parallax"  drifts against the scroll
   data-motion="count"     counts up to the number in it    data-motion="header"    gets data-scrolled and data-hidden to style
   data-motion-role="reveal-2"   which tokens to use: --taste-time-<role>, -ease-, -step-, -y-, -x-, -scale-, -turn-, -blur-, -clip-,
                                 -opacity-, -speed- (px a second, below 0 to the left), -rate-. Default: the value of data-motion
   data-motion-parts="children"  its children one after the other, or "words", "letters"; default: itself
   data-motion-delay="200"       ms to wait first           data-motion-at="0.85"      how far down the screen a reveal begins

   data-motion-axis="y"           a marquee that runs up (below 0) or down

   In a canvas piece: taste.setup('id', (root) => tasteMotion(root, { replay: 3000 })), which rests, then plays again and again.
   It returns a function that stops it: a Pause button calls that, and tasteMotion again to go on. On a page that adds things later,
   call tasteMotion() again: what already moves is left alone.
   Everything stands still, at its end, when the reader asks for reduced motion. Without this script everything is simply there. */
;(() => {
  'use strict'
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  /** what is under way already */
  const busy = new WeakSet()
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
        const box = document.createDocumentFragment()
        const piece = (text) => { const e = document.createElement('span'); e.style.display = 'inline-block'; e.textContent = text; return e }
        for (const b of t.data.split(/(\s+)/)) {
          if (!b.trim()) { box.append(b); continue }
          const word = piece(by === 'letters' ? '' : b) // the letters of a word stay on one line
          word.setAttribute('aria-hidden', 'true')
          const own = by === 'letters' ? [...b].map(piece) : [word]
          if (by === 'letters') word.append(...own)
          for (const e of own) { e.dataset.motionPart = ''; parts.push(e) }
          box.append(word)
        }
        t.replaceWith(box)
      }
      if (/^H[1-6]$/.test(el.tagName)) el.setAttribute('aria-label', whole)
      else { const r = document.createElement('span'); r.textContent = whole; r.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)'; el.prepend(r) }
      return parts
    }
    const partsOf = (el) => (el.dataset.motionParts === 'children' ? [...el.children] : /^(words|letters)$/.test(el.dataset.motionParts) ? split(el, el.dataset.motionParts) : [el])
    // where a part starts from, over its own place, size and look; it ends as the page has it
    const two = (v) => { const p = []; let deep = 0, at = ''; for (const c of v + ' ') { if (c === '(') deep++; if (c === ')') deep--; if (c === ' ' && !deep) { if (at) p.push(at); at = '' } else at += c } return p }
    const shifted = (css, x, y) => { const p = css.translate === 'none' ? [] : two(css.translate); return `calc(${p[0] || '0px'} + ${x}px) calc(${p[1] || '0px'} + ${y}px)` }
    const from = (v, css) => {
      const f = {}
      if (v.x || v.y) f.translate = shifted(css, v.x, v.y)
      if (v.scale !== 1) f.scale = css.scale === 'none' ? String(v.scale) : css.scale.split(' ').map((n) => parseFloat(n) * v.scale).join(' ')
      if (v.turn) f.rotate = css.rotate === 'none' ? `${v.turn}deg` : /^[-\d.]+deg$/.test(css.rotate) ? `${parseFloat(css.rotate) + v.turn}deg` : css.rotate
      if (v.opacity !== 1) f.opacity = v.opacity * css.opacity
      if (v.blur) f.filter = `blur(${v.blur}px)`
      if (v.clip) f.clipPath = `inset(0 0 ${v.clip}% 0)`
      return [{ ...f, offset: 0 }, { ...(v.clip && css.clipPath === 'none' ? { clipPath: 'inset(0 0 0 0)' } : {}), offset: 1 }]
    }
    const play = (el) => {
      const v = read(el), wait = +el.dataset.motionDelay || 0
      return partsOf(el).map((p, i) => p.animate(from(v, getComputedStyle(p)), { duration: v.time, delay: wait + i * v.step, easing: v.ease, fill: 'backwards' }))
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
    const all = [...root.querySelectorAll('[data-motion]')].filter((e) => !busy.has(e)), of = (k) => all.filter((e) => e.dataset.motion === k)

    all.forEach((e) => busy.add(e))
    off.push(() => all.forEach((e) => busy.delete(e)))
    const stop = () => { off.splice(0).forEach((f) => f()) }

    for (const el of of('marquee')) {
      // its content twice and more, moved by the length of one
      const v = read(el), up = el.dataset.motionAxis === 'y', track = document.createElement('div'), one = document.createElement('div')
      const css = getComputedStyle(el), gap = up ? css.rowGap : css.columnGap, space = gap === 'normal' ? '0px' : gap, was = el.style.overflow
      const line = `display:flex;flex:none;${up ? 'flex-direction:column;' : ''}`
      track.style.cssText = line + (up ? '' : 'width:max-content')
      one.style.cssText = `${line}align-items:center;gap:${space};padding-${up ? 'bottom' : 'right'}:${space}`
      one.append(...el.childNodes)
      track.append(one); el.append(track); el.style.overflow = 'hidden'
      let a = null, long = 0
      // measured again when a picture or a font arrives, or the window changes
      const build = () => {
        const side = up ? 'height' : 'width', whole = up ? el.offsetHeight : el.offsetWidth, zoom = el.getBoundingClientRect()[side] / whole || 1
        const w = one.getBoundingClientRect()[side] / zoom, need = w ? Math.min(20, Math.ceil(whole / w)) : 0
        if (!w || !v.speed || (Math.abs(w - long) < 0.5 && track.children.length === need + 1)) return
        const done = a ? (a.effect.getComputedTiming().progress ?? 0) : 0
        a?.cancel()
        while (track.children.length > 1) track.lastChild.remove()
        for (let i = 0; i < need; i++) { const c = one.cloneNode(true); c.setAttribute('aria-hidden', 'true'); c.inert = true; track.append(c) }
        const ends = ['translate(0, 0)', up ? `translate(0, ${-w}px)` : `translate(${-w}px, 0)`], ms = (w / Math.abs(v.speed)) * 1000
        a = track.animate({ transform: v.speed < 0 ? ends : ends.reverse() }, { duration: ms, iterations: Infinity })
        a.currentTime = done * ms
        long = w
      }
      const watch = new ResizeObserver(build)
      watch.observe(one); watch.observe(el)
      build()
      off.push(() => { watch.disconnect(); a?.cancel(); el.append(...one.childNodes); track.remove(); el.style.overflow = was })
    }

    const drift = of('parallax').map((el) => { const css = getComputedStyle(el), own = { translate: css.translate }, was = el.style.translate; off.push(() => { el.style.translate = was }); return { el, rate: read(el).rate, at: (y) => shifted(own, 0, y) } })
    const showing = [...of('load'), ...of('reveal')]
    if (replay) {
      // a canvas has no scroll: rest at the end, then play it all again
      const again = () => { showing.forEach(play); of('count').forEach(count) }
      const t = setInterval(again, replay)
      off.push(() => clearInterval(t))
      for (const d of drift) { const a = d.el.animate({ translate: [d.at(-160 * d.rate), d.at(160 * d.rate)] }, { duration: replay, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }); off.push(() => a.cancel()) }
      for (const el of of('header')) { const h = setInterval(() => { el.toggleAttribute('data-scrolled'); el.toggleAttribute('data-hidden') }, replay / 2); off.push(() => { clearInterval(h); el.removeAttribute('data-scrolled'); el.removeAttribute('data-hidden') }) }
      return stop
    }

    of('load').forEach(play)
    // held on the first frame until it is in view. Where it is counts, not where it is drawn: a line under a mask starts outside it
    let waiting = [...of('reveal'), ...of('count')].map((el) => {
      const held = el.dataset.motion === 'reveal' ? play(el) : [], v = read(el), self = held.length === 1 && partsOf(el)[0] === el
      held.forEach((a) => a.pause())
      off.push(() => held.forEach((a) => a.cancel()))
      return { el, held, down: self ? v.y : 0, at: Math.min(1, Math.max(0.1, +el.dataset.motionAt || 0.9)) }
    })
    if (waiting.length) {
      const go = (w) => { if (w.held.length) w.held.forEach((a) => a.play()); else count(w.el) }
      const ended = (e) => e.scrollHeight - e.clientHeight - e.scrollTop < 3
      let due = false
      const look = (box) => {
        due = false
        // at the foot of the page nothing can come further up
        const foot = ended(document.scrollingElement || document.documentElement) || (box && ended(box))
        waiting = waiting.filter((w) => {
          if (!w.el.isConnected || !w.el.getClientRects().length) return w.el.isConnected
          const y = w.el.getBoundingClientRect().top - w.down
          if (y > innerHeight * (foot ? 1 : w.at)) return true
          go(w)
          return false
        })
      }
      const soon = (e) => { if (due || !waiting.length) return; due = true; const box = e?.target instanceof Element ? e.target : null; requestAnimationFrame(() => look(box)) }
      document.addEventListener('scroll', soon, { passive: true, capture: true }) // the page's scroll, or that of a window in it
      off.push(() => document.removeEventListener('scroll', soon, { capture: true }))
      on(window, 'resize', soon); on(window, 'beforeprint', () => { waiting.splice(0).forEach((w) => w.held.forEach((a) => a.finish())) })
      const sizes = new ResizeObserver(() => soon())
      sizes.observe(document.documentElement); waiting.forEach((w) => sizes.observe(w.el))
      off.push(() => sizes.disconnect())
      look(null)
    }
    if (drift.length) {
      const move = () => { for (const d of drift) { const r = d.el.parentElement.getBoundingClientRect(); d.el.style.translate = d.at(+((r.top + r.height / 2 - innerHeight / 2) * -d.rate).toFixed(1)) } }
      on(window, 'scroll', move); on(window, 'resize', move); move()
    }
    for (const el of of('header')) {
      let last = scrollY
      on(window, 'scroll', () => { const y = scrollY; el.toggleAttribute('data-scrolled', y > 8); if (Math.abs(y - last) > 6) { el.toggleAttribute('data-hidden', y > last && y > 120); last = y } })
    }
    return stop
  }
  window.tasteMotion = tasteMotion
  const start = () => tasteMotion(document)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()
