// @ts-check
// loop 5 U2 (R-01): records what moves. Added before a page loads, in a world of its own (lib/motion.mjs): the page's scripts cannot see
// it, read it or change the functions it uses. It reads; it writes nothing to the page.
// Two sources: document.getAnimations() each frame (CSS animations, transitions, element.animate, scroll timelines: their own timing),
// and, for motion a script draws, the computed look of every element whose style attribute changes, frame by frame.
// Out of it come numbers, and words of its own lists: never a class, an id, a keyframe's name or a text.
(() => {
  const g = /** @type {any} */ (globalThis)
  if (g.__motion || window !== window.top) return
  const MOST = 600, SAMPLES = 420, LONG = 1000, ANIMS = 1500
  const PROPS = ['opacity', 'transform', 'translate', 'scale', 'rotate', 'filter', 'backdropFilter', 'clipPath', 'maskImage', 'color', 'backgroundColor', 'backgroundPosition', 'borderColor', 'boxShadow', 'width', 'height', 'top', 'left', 'right', 'bottom', 'strokeDashoffset', 'strokeDasharray', 'letterSpacing', 'gridTemplateRows', 'maxHeight', 'visibility', 'offsetDistance', 'd']
  const t0 = performance.now(), now = () => Math.round((performance.now() - t0) * 10) / 10
  /** @type {any[]} */
  const els = [], anims = [], scroll = [], marks = []
  /** @type {Map<Element, any>} */
  const known = new Map()
  const seen = new WeakSet(), moved = new Set()
  let frames = 0, frameAt = 0, cutEls = 0, cutAnims = 0, phase = 'load', on = true, lastY = -1
  /** what scrolls: the page, or a window of its own that holds it @type {Element | null} */
  let win = null
  /** what the pointer rests on; not on the global, where an element's id could stand @type {[string, Element][] | null} */
  let targets = null
  const top = () => (win ? win.scrollTop : scrollY)
  const round = (/** @type {number} */ v, k = 100) => Math.round(v * k) / k

  /** what a thing is, in words of this file @param {Element} e */
  const kindOf = (e) => { try { return kindIn(e) } catch { return 'block' } } // a form's field named tagName or closest stands in its place
  /** @param {Element} e */
  const kindIn = (e) => {
    const t = e.tagName.toLowerCase()
    if (e.closest('svg') && t !== 'svg') return 'line'
    if (/^(img|picture|video|canvas|svg|iframe)$/.test(t)) return t === 'svg' ? 'drawing' : t === 'canvas' ? 'scene' : 'media'
    if (e.closest('header, nav, [role=banner]')) return e.matches('header, nav, [role=banner]') ? 'header' : 'nav item'
    const h = e.closest('h1, h2, h3, [role=heading]')
    if (h) return h === e ? 'heading' : 'part of a heading'
    if (e.matches('button, [role=button], a[href]')) return e.querySelector('img, picture, video') || e.getBoundingClientRect().height > 160 ? 'card' : 'button'
    if (e.matches('article, li') && e.getBoundingClientRect().height > 100 && e.getBoundingClientRect().width < innerWidth * 0.8) return 'card'
    if (/^(section|main|article|footer)$/.test(t) && e.getBoundingClientRect().width > innerWidth * 0.8) return 'section'
    if (e.querySelector('h1, h2, h3')) return 'block'
    if (e.querySelector('img, picture, video, canvas')) return 'media'
    return (e.textContent || '').trim() ? 'text' : 'shape'
  }
  /** the element's place in the document at rest, its number, its parent's @param {Element} e */
  const note = (e) => {
    let k = known.get(e)
    if (k) return k
    if (els.length >= MOST) { cutEls++; return null }
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    k = { i: els.length, kind: kindOf(e), box: [r.left, r.top + top(), r.width, r.height].map((v) => round(v, 1)), fixed: cs.position === 'fixed', chars: (e.textContent || '').trim().length, up: -1, s: [] }
    known.set(e, k); els.push(k)
    // which items follow each other: those with one parent (a word's parent may be a mask of its own: then its parent's)
    let p = e.parentElement
    while (p && p.children.length === 1 && p !== document.body) p = p.parentElement
    if (p) { let n = ups.get(p); if (n === undefined) ups.set(p, n = ups.size); k.up = n; k.at = [...p.children].findIndex((c) => c.contains(e)) }
    return k
  }
  /** @type {Map<Element, number>} */
  const ups = new Map()
  /** @type {Map<Element, any>} what stands still on the screen while the page moves */
  const holds = new Map()

  /** transform, translate, scale and rotate as one: x, y, scale, turn @param {CSSStyleDeclaration} cs @param {Element} e */
  const look = (cs, e) => {
    let x = 0, y = 0, sc = 1, turn = 0
    const m = cs.transform !== 'none' ? new DOMMatrixReadOnly(cs.transform) : null
    if (m) { x = m.m41; y = m.m42; sc = Math.hypot(m.m11, m.m12, m.m13); turn = (Math.atan2(m.m12, m.m11) * 180) / Math.PI }
    if (cs.translate && cs.translate !== 'none') {
      const r = /** @type {any} */ (e), at = cs.translate.split(' ')
      const px = (/** @type {string} */ v, /** @type {number} */ whole) => (v ? (v.endsWith('%') ? (parseFloat(v) / 100) * whole : parseFloat(v)) : 0)
      x += px(at[0], r.offsetWidth || 0); y += px(at[1], r.offsetHeight || 0)
    }
    if (cs.scale && cs.scale !== 'none') sc *= parseFloat(cs.scale)
    if (cs.rotate && cs.rotate !== 'none') turn += parseFloat(cs.rotate) || 0
    const blur = /blur\(([\d.]+)px\)/.exec(cs.filter || '')
    const clip = /^inset\(([\d.]+)(%|px)?(?: ([\d.]+)(%|px)?)?(?: ([\d.]+)(%|px)?)?(?: ([\d.]+)(%|px)?)?/.exec(cs.clipPath || '')
    // the clipped share: the largest side of an inset
    const cl = clip ? Math.max(...[1, 3, 5, 7].map((i) => (clip[i] && clip[i + 1] === '%' ? parseFloat(clip[i]) : 0))) : 0
    const dash = parseFloat(cs.strokeDashoffset) || 0
    return [round(Number(cs.opacity), 1000), round(x), round(y), round(sc, 1000), round(turn, 10), blur ? round(Number(blur[1]), 10) : 0, round(cl, 10), round(dash, 10)]
  }
  const same = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.every((v, i) => v === b[i])
  const sample = (/** @type {Element} */ e) => {
    const k = note(e)
    if (!k || k.s.length >= LONG || !e.isConnected) return
    if (k.s.length >= SAMPLES && now() - k.s[k.s.length - 1][0] < 45) return // moves on and on: fewer frames of it do
    const v = look(getComputedStyle(e), e), last = k.s[k.s.length - 1]
    // a rest is kept as its first and its last frame
    if (last && same(last[2], v)) { const b = k.s[k.s.length - 2]; if (b && same(b[2], v)) { last[0] = now(); last[1] = Math.round(top()) } else k.s.push([now(), Math.round(top()), v]); return }
    k.s.push([now(), Math.round(top()), v])
  }

  /** it moves again after a rest: it stood as it was till the last frame @param {Element} e */
  const rested = (e) => {
    const s = known.get(e)?.s, last = s?.[s.length - 1]
    if (last && s.length < LONG && frameAt > last[0] + 20) s.push([frameAt, last[1], last[2]])
  }

  /** a colour in numbers, whole, or null: anything may stand in brackets when a page writes var() beside it @param {unknown} v */
  const colour = (v) => { const s = String(v ?? ''); return s.length <= 80 && /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\((?:[-+\d.e]+(?:%|deg)?|none|[\s,/]){1,24}\)|color\((?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020)(?:[-+\d.e]+%?|none|[\s/]){1,20}\))$/i.test(s) ? s : null }
  /** a keyframe value in numbers where it is a length, else a word of this file's @param {string} p @param {any} v */
  const frameValue = (p, v) => {
    const s = String(v ?? '')
    if (/color/i.test(p)) return colour(s)
    if (p === 'translate' && /^[-\d.a-z%, +*/()]{1,160}$/i.test(s)) return s
    if (/^(opacity|scale|rotate|width|height|top|left|right|bottom|strokeDashoffset|maxHeight|letterSpacing)$/.test(p)) return /^[-\d.a-z% ]{1,40}$/i.test(s) ? s : null
    if (p === 'transform') return /^(?:none|(?:(?:translate|translate3d|translateX|translateY|translateZ|scale|scale3d|scaleX|scaleY|rotate|rotateX|rotateY|rotateZ|skewX|skewY|skew|perspective|matrix|matrix3d)\([-\d.a-z%, +*/()]{1,120}\) ?){1,6})$/i.test(s) ? s.slice(0, 200) : null
    if (/filter/i.test(p)) return /^(?:none|(?:(?:blur|brightness|saturate|contrast|grayscale|opacity)\([-\d.a-z%]{1,16}\) ?){1,4})$/i.test(s) ? s : null
    if (p === 'clipPath') return /^(?:none|(?:inset|circle|ellipse|polygon)\([-\d.a-z%, ]{1,120}\))$/i.test(s) ? s : null
    return null
  }
  const readAnim = (/** @type {any} */ a) => {
    const f = a.effect
    if (!f?.target) return
    if (anims.length >= ANIMS) { cutAnims++; return }
    let t, k
    try { t = f.getComputedTiming(); k = f.getKeyframes() } catch { return }
    const props = PROPS.filter((p) => k.some((/** @type {any} */ x) => p in x))
    if (!props.length) return
    const el = note(f.target)
    if (!el) return
    const r = f.target.getBoundingClientRect(), tl = a.timeline
    const kind = /Scroll/.test(tl?.constructor?.name ?? '') ? 'scroll' : /View/.test(tl?.constructor?.name ?? '') ? 'view' : 'time'
    const ends = (/** @type {any} */ x) => Object.fromEntries(props.map((p) => [p, frameValue(p, x[p])]).filter((e) => e[1] !== null))
    // CSS puts the easing on the keyframes, a script on the whole; a transition on the whole as well
    const own = t.easing && t.easing !== 'linear' ? t.easing : k[0]?.easing
    const turned = /reverse/.test(t.direction) // it runs from its end to its start
    const all = k.length > 2 && k.length <= 80 && kind === 'time' ? k.map((/** @type {any} */ x) => ({ at: round(Number(x.computedOffset) || 0, 1000), look: ends(x) })) : null
    if (turned && all) { all.reverse(); for (const x of all) x.at = round(1 - x.at, 1000) }
    const even = k.every((/** @type {any} */ x) => !x.easing || x.easing === 'linear')
    anims.push({
      all, even: even && (!t.easing || t.easing === 'linear'),
      el: el.i, own: targets?.some((t) => t[1] === f.target) ?? false, by: a.constructor.name === 'CSSTransition' ? 'transition' : a.constructor.name === 'CSSAnimation' ? 'css' : 'script', line: kind, axis: tl?.axis === 'inline' || tl?.axis === 'x' ? 'x' : 'y',
      props, from: k.length ? ends(k[turned ? k.length - 1 : 0]) : {}, to: k.length ? ends(k[turned ? 0 : k.length - 1]) : {}, stops: k.length,
      ms: typeof t.duration === 'number' ? round(t.duration, 1) : 0, delay: kind === 'time' ? round(t.delay, 1) : 0, loops: t.iterations === Infinity ? -1 : round(t.iterations, 10), alternate: /alternate/.test(t.direction),
      ease: /^(?:linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier\([-\d., ]{1,60}\))$/.test(String(own)) ? String(own) : /^linear\(/.test(String(own)) ? 'spring' : /^steps/.test(String(own)) ? 'steps' : null,
      pseudo: !!f.pseudoElement, at: now(), began: typeof a.startTime === 'number' && kind === 'time' ? round(a.startTime - t0, 1) : null, y: Math.round(top()), top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), phase,
    })
  }

  const tick = () => {
    if (!on) return
    frames++
    try {
      // one made ahead and held still begins when it is let go
      for (const a of document.getAnimations()) if (!seen.has(a) && a.playState !== 'paused') { seen.add(a); try { readAnim(a) } catch {} }
      // an element whose style moved lately is read each frame until it has rested for a while
      const t = now()
      frameAt = t
      for (const m of moved) { try { sample(m.e) } catch {} if (t - m.t > 260) { moved.delete(m); byEl.delete(m.e) } }
      const y = Math.round(top())
      if (y !== lastY) { if (scroll.length < 4000) scroll.push([t, y]); lastY = y }
    } catch {}
    requestAnimationFrame(tick)
  }
  /** @type {Map<Element, any>} */
  const byEl = new Map()
  const LIVE = /(?:^|[;\s])(?:-webkit-)?(?:transform|translate|scale|rotate|opacity|filter|clip-path|stroke-dashoffset)\s*:/i
  const watch = new MutationObserver((list) => {
    if (!on) return
    for (const m of list) {
      const e = /** @type {Element} */ (m.target)
      // an attribute an SVG library writes, or a style that holds something that moves
      if (m.attributeName === 'style' && !LIVE.test(e.getAttribute('style') || '') && !LIVE.test(m.oldValue || '')) continue
      const k = byEl.get(e)
      if (k) k.t = now()
      else if (byEl.size < 300) { const n = { e, t: now() }; byEl.set(e, n); moved.add(n); try { rested(e) } catch {} } // the next frame takes the new value: every value is then as old as the others
      else cutEls++
    }
  })
  watch.observe(document, { subtree: true, attributes: true, attributeFilter: ['style', 'transform'], attributeOldValue: true })
  requestAnimationFrame(tick)

  /** counts that run up: a short text whose number changes @type {Map<Node, any>} */
  const counts = new Map()
  const words = new MutationObserver((list) => {
    if (!on) return
    for (const m of list) {
      const n = m.type === 'characterData' ? m.target : m.addedNodes[0]
      const e = n?.nodeType === 3 ? n.parentElement : null, v = e && /^\D{0,3}([\d.,]{1,12})\D{0,4}$/.exec((e.textContent || '').trim())
      if (!v || !e) continue
      const had = counts.get(e)
      const c = had && now() - had.to < 400 ? had : { n: 0, from: now(), to: now(), y: Math.round(top()) }
      if (!counts.has(e) && counts.size >= 60) continue
      c.n++; c.to = now(); c.last = parseFloat(v[1].replace(/,/g, '')); c.first ??= c.last; counts.set(e, c)
    }
  })
  words.observe(document, { subtree: true, childList: true, characterData: true })

  g.__motion = {
    /** names the part of the visit that begins now @param {string} p */
    phase(p) { phase = p; marks.push([now(), p]); return now() },
    now,
    /** finds what scrolls, and says where a wheel over it is: near its left edge, where nothing is hovered */
    ground() {
      const d = document.documentElement
      if (d.scrollHeight < innerHeight * 1.15) {
        let best = null, most = 0
        for (const e of document.querySelectorAll('body, body *')) {
          const r = e.getBoundingClientRect()
          if (r.width < innerWidth * 0.5 || r.height < innerHeight * 0.5 || e.scrollHeight < e.clientHeight * 1.3 || !/auto|scroll/.test(getComputedStyle(e).overflowY)) continue
          if (e.scrollHeight > most) { most = e.scrollHeight; best = e }
        }
        win = best
      }
      const r = win?.getBoundingClientRect()
      return { x: Math.round((r?.left ?? 0) + 3), y: Math.round((r?.top ?? 0) + (r?.height ?? innerHeight) / 2), height: win ? win.scrollHeight : d.scrollHeight, view: win ? win.clientHeight : innerHeight, windowed: !!win }
    },
    top: () => Math.round(top()),
    /** grows while things move */
    busy: () => anims.length + els.reduce((n, k) => n + k.s.length, 0),
    /** after one turn of the wheel at t: how long the page went on moving @param {number} t */
    glide(t) { const l = scroll.filter((x) => x[0] >= t); return l.length ? { ms: Math.round(l[l.length - 1][0] - l[0][0]), frames: l.length } : null },
    /** U5: one of each kind of thing a pointer rests on, the largest of its kind near the top; brings the nth into view and says where it is @param {number} n */
    target(n) {
      if (!targets) {
        const pick = new Map()
        for (const e of document.querySelectorAll('a[href], button, [role=button], article, li')) {
          const r = e.getBoundingClientRect(), k = kindOf(e)
          if (r.width < 24 || r.height < 12 || r.width > innerWidth * 0.9 || !/^(button|card|nav item)$/.test(k)) continue
          const cs = getComputedStyle(e), solid = !/^rgba\(.*, 0\)$|^transparent$/.test(cs.backgroundColor) || cs.borderTopWidth !== '0px'
          const name = k === 'button' ? (solid ? 'button' : 'link') : k
          if (!pick.has(name)) pick.set(name, e)
        }
        targets = [...pick]
      }
      const t = targets[n]
      if (!t || !t[1].isConnected) return null
      t[1].scrollIntoView({ block: 'center', behavior: 'instant' })
      const r = t[1].getBoundingClientRect()
      return { name: t[0], x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
    },
    /** does the pointer rest on it? @param {number} n */
    holds(n) { return !!targets?.[n]?.[1].matches(':hover') },
    /** the header as it stands: is it there, how high, on what ground */
    header() {
      const all = [...document.querySelectorAll('header, [role=banner], nav')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > innerWidth * 0.5 && r.height > 20 && r.height < 260 })
      const e = all.find((x) => { for (let p = x; p && p !== document.body; p = /** @type {Element} */ (p.parentElement)) if (/fixed|sticky/.test(getComputedStyle(p).position)) return true; return false }) ?? all[0]
      if (!e) return null
      const r = e.getBoundingClientRect()
      let ground = '', held = false, shadow = false, blur = false
      for (let p = /** @type {Element | null} */ (e); p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); held ||= /fixed|sticky/.test(cs.position); if (!ground && !/^rgba\(.*, 0\)$|^transparent$/.test(cs.backgroundColor)) ground = cs.backgroundColor; shadow ||= cs.boxShadow !== 'none'; blur ||= /blur/.test(cs.backdropFilter || '') }
      return { held, top: Math.round(r.top), h: Math.round(r.height), seen: r.bottom > 4 && r.top < innerHeight && Number(getComputedStyle(e).opacity) > 0.1, ground: colour(ground) ?? null, shadow, blur }
    },
    /** no more reading */
    stop() { on = false; watch.disconnect(); words.disconnect() },
    /** R-04: called every few turns of the wheel: which large blocks stand still on the screen while the page moves, sticky or held by a script */
    stay() {
      const y = top(), all = document.querySelectorAll('body *')
      for (let i = 0; i < Math.min(all.length, 4000); i++) {
        const e = all[i], r = e.getBoundingClientRect()
        if (r.height < innerHeight * 0.3 || r.width < 200 || r.bottom < 0 || r.top > innerHeight) { const h = holds.get(e); if (h?.from !== undefined && h.to === undefined) h.to = Math.min(y, h.y); continue }
        const h = holds.get(e)
        if (!h) { if (holds.size < 1500) holds.set(e, { y, top: r.top }); continue }
        if (h.to !== undefined || y - h.y < 40) continue
        if (Math.abs(r.top - h.top) <= 2) { if (h.from === undefined) { h.first = !h.was; h.from = h.was ? h.was.y + (h.was.top - h.top) : h.y; h.at = h.top; h.box = [r.left, h.from + h.top, r.width, r.height].map(Math.round) } h.y = y; continue }
        // let go: it moves with the page again, one for one
        if (h.from !== undefined) { h.to = Math.max(h.y, Math.min(y, y + (r.top - h.at))); continue }
        h.was = { y: h.y, top: h.top }; h.y = y; h.top = r.top
        // caught between two looks: it moved less than the page did
        const less = y - h.was.y - (h.was.top - r.top)
        if (less > 3 && less < y - h.was.y) h.was = { y: y - less, top: r.top }
      }
    },
    /** the blocks that stood still for a while and were let go again */
    pins() {
      const out = /** @type {any[]} */ ([]), took = /** @type {[Element, any][]} */ ([])
      for (const [e, h] of [...holds].filter(([, h]) => h.from >= 0 && !(h.first && h.to === undefined)).sort((a, b) => b[1].box[2] * b[1].box[3] - a[1].box[2] * a[1].box[3])) {
        const hold = Math.round((h.to ?? h.y) - h.from)
        if (hold < 80 || out.length >= 40 || took.some(([p, o]) => p.contains(e) && Math.abs(o.from - h.from) < 60)) continue
        took.push([e, h])
        out.push({ box: h.box, hold, top: Math.round(h.at) })
      }
      return out
    },
    take() {
      return {
        v: 1, frames, took: now(), w: innerWidth, h: innerHeight, height: win ? win.scrollHeight : document.documentElement.scrollHeight, cut: { elements: cutEls, animations: cutAnims },
        els: els.map((k) => ({ ...k, s: k.s.length > 1 ? k.s : [] })), anims, scroll, marks,
        counts: [...counts.values()].filter((c) => c.n >= 5).map((c) => ({ ms: Math.round(c.to - c.from), at: Math.round(c.from), y: c.y })),
      }
    },
  }
})()
