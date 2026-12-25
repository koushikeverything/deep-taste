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
  const UP = Object.getOwnPropertyDescriptor(Node.prototype, 'parentElement')?.get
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
    // 1.5.1: a link drawn inside a picture is a link
    if (e.closest('svg') && t !== 'svg') return t !== 'a' ? 'line' : e.closest('header, nav, [role=banner]') ? 'nav item' : 'button'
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
  /** @type {Set<Element> | null} */
  let small = null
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
  /** 1.5.1: one thing the pointer can stand on: small, or a card of up to a screen @param {Element} e */
  const one = (e) => { const h = e.getBoundingClientRect().height; return h < innerHeight * 0.4 || (h < innerHeight * 0.9 && e.matches('a, button, li, article, [role=button]')) }
  /** 1.5.1: small things the wheel brought under the pointer (true), or took from it, a moment ago @type {[Element, number, boolean][]} */
  let passed = []
  /** @type {Set<Element>} */
  let hovered = new Set()
  const pass = (/** @type {number} */ t) => {
    if (phase !== 'scroll' && phase !== 'back') return
    const at = new Set([...document.querySelectorAll('body :hover')].filter(one))
    passed = passed.filter((p) => t - p[1] < 45)
    for (const e of at) if (!hovered.has(e)) passed.push([e, t, true])
    for (const e of hovered) if (!at.has(e)) passed.push([e, t, false])
    hovered = at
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
      under: (() => { if (phase.startsWith('hover ')) return stoodOn.some((e) => e.contains(f.target)) ? 'left' : ''
        const p = passed.filter((x) => x[0].contains(f.target)); return p.length ? (p[p.length - 1][2] ? 'in' : 'out') : '' })(),
      ease: /^(?:linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier\([-\d., ]{1,60}\))$/.test(String(own)) ? String(own) : /^linear\(/.test(String(own)) ? 'spring' : /^steps/.test(String(own)) ? 'steps' : null,
      pseudo: !!f.pseudoElement, at: now(), began: typeof a.startTime === 'number' && kind === 'time' ? round(a.startTime - t0, 1) : null, y: Math.round(top()), top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), phase,
    })
  }

  const tick = () => {
    if (!on) return
    frames++
    try {
      pass(now())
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
  /** 1.5.1: clocks: a short text of digits that changes once a second @type {Map<Element, { t: number[], y: number }>} */
  const beats = new Map()
  const words = new MutationObserver((list) => {
    if (!on) return
    for (const m of list) {
      const n = m.type === 'characterData' ? m.target : m.addedNodes[0]
      const d = n?.nodeType === 3 ? n.parentElement : null
      if (d && /^[\d:.\s]{1,12}$/.test((d.textContent || '').trim())) {
        const b = beats.get(d) ?? { t: [], y: Math.round(d.getBoundingClientRect().top + top()) }
        if (beats.has(d) || beats.size < 60) { if (b.t.length < 40 && now() - (b.t[b.t.length - 1] ?? -99) > 20) b.t.push(now()); beats.set(d, b) }
      }
      const e = n?.nodeType === 3 ? n.parentElement : null, v = e && /^\D{0,3}([\d.,]{1,12})\D{0,4}$/.exec((e.textContent || '').trim())
      if (!v || !e) continue
      const had = counts.get(e)
      const c = had && now() - had.to < 400 ? had : { n: 0, from: now(), to: now(), y: Math.round(top()) }
      if (!counts.has(e) && counts.size >= 60) continue
      c.n++; c.to = now(); c.last = parseFloat(v[1].replace(/,/g, '')); c.first ??= c.last; counts.set(e, c)
    }
  })
  words.observe(document, { subtree: true, childList: true, characterData: true })

  /** 1.5.1: the page pushed down near its top, after it had been drawn: when, how far, and how high what now fills the gap is @type {{ t: number, px: number, h: number }[]} */
  const pushes = []
  let shifts = /** @type {PerformanceObserver | null} */ (null)
  try {
    shifts = new PerformanceObserver((l) => {
      if (!on || phase !== 'load') return
      for (const x of /** @type {any[]} */ (l.getEntries())) {
        const wide = (x.sources ?? []).filter((/** @type {any} */ s) => s.previousRect.width > innerWidth * 0.5 && s.previousRect.height > 0 && s.previousRect.top < 220 && s.currentRect.top - s.previousRect.top > 0)
        if (!wide.length || pushes.length >= 200) continue
        const s = wide.reduce((/** @type {any} */ a, /** @type {any} */ b) => (b.previousRect.top < a.previousRect.top ? b : a)), px = s.currentRect.top - s.previousRect.top
        // the thing that came in: the largest box in the gap that does not hold what was pushed
        let e = document.elementsFromPoint(innerWidth / 2, Math.max(1, s.previousRect.top + px / 2)).find((x) => !x.contains(s.node)) ?? null
        for (let i = 0, p = e; e && i < 60; i++) { p = p && over(p); if (!p || p.contains(s.node)) break; e = p }
        let h = e?.getBoundingClientRect().height ?? 0
        // a header that took a bar in is higher by that bar: the bar in it is what came
        if (e && h > px + 12 && (e.matches('header, nav, [role=banner]') || e.querySelector('header, nav, [role=banner]') || /fixed|sticky/.test(getComputedStyle(e).position))) h = [...e.querySelectorAll('*')].slice(0, 400).map((d) => d.getBoundingClientRect()).find((d) => d.width > innerWidth * 0.5 && Math.abs(d.height - px) <= 4 && d.top < s.previousRect.top + px)?.height ?? h
        pushes.push({ t: round(x.startTime - t0, 1), px, h: Math.round(h) })
      }
    })
    shifts.observe({ type: 'layout-shift', buffered: true })
  } catch {}

  /** the element around one, read past a form's own fields (a field can be named parentElement) @param {Element} e @returns {Element | null} */
  const over = (e) => (UP ? UP.call(e) : e.parentElement)
  /** does it hold even the fixed things in it? @param {CSSStyleDeclaration} cs */
  const places = (cs) => cs.transform !== 'none' || cs.perspective !== 'none' || cs.filter !== 'none' || (cs.backdropFilter || 'none') !== 'none' || /paint|layout|strict|content/.test(cs.contain) || /transform|perspective|filter/.test(cs.willChange)
  /** 1.5.1: is it seen: on the screen, not see-through, not cut off by a box around it @param {Element} e */
  const shown = (e) => {
    const r = e.getBoundingClientRect(), own = getComputedStyle(e)
    let [l, t, ri, b] = [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)], o = 1, pos = own.position
    if (r.width < 2 || r.height < 2 || own.visibility === 'hidden') return false
    for (let p = /** @type {Element | null} */ (e), i = 0; p && p !== document.documentElement && i < 200; p = over(p), i++) {
      const cs = getComputedStyle(p)
      o *= Number(cs.opacity)
      if (cs.display === 'none') return false
      if (p === e) continue
      // a fixed thing is not cut by the boxes around it, an absolute one only from the box it is placed in
      if (pos === 'fixed' ? !places(cs) : pos === 'absolute' ? cs.position === 'static' && !places(cs) : false) continue
      if (p !== document.body && cs.overflowY !== 'visible' && cs.display !== 'inline' && cs.display !== 'contents') { const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); ri = Math.min(ri, q.right); b = Math.min(b, q.bottom) }
      pos = cs.position
    }
    return o > 0.1 && (ri - l) * (b - t) > r.width * r.height * 0.4 && ri > l && b > t
  }
  /** does the page lie over it? Told only of what a pointer can meet @param {Element} e @param {Element} held */
  const under = (e, held) => {
    const r = e.getBoundingClientRect()
    if (getComputedStyle(e).pointerEvents === 'none') return false
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!at && !held.contains(at) && !at.contains(held)
  }
  /** a full-screen window the whole page moves in is no bar @param {Element} h @param {DOMRect} r */
  const windowOf = (h, r) => r.width > innerWidth * 0.8 && r.height > innerHeight * 0.8 && (h.scrollHeight > innerHeight * 1.3 || [...h.children].some((c) => c.getBoundingClientRect().height > innerHeight * 1.3 || [...c.children].some((d) => d.getBoundingClientRect().height > innerHeight * 1.3)))
  /** does a sticky thing stand where it sticks? @param {CSSStyleDeclaration} cs @param {DOMRect} r */
  const stuck = (cs, r) => { const a = parseFloat(cs.top), b = parseFloat(cs.bottom); return (Number.isFinite(a) && Math.abs(r.top - a) < 2) || (Number.isFinite(b) && Math.abs(innerHeight - r.bottom - b) < 2) }
  /** the bar a thing stands in: a rail whole, else the largest box around it, up to what is held, that is still a strip @param {Element} e @param {Element} held @param {DOMRect} hr */
  const boxOf = (e, held, hr) => {
    if (hr.width <= innerWidth * 0.3 && hr.height > innerHeight * 0.5) return held
    let best = e, h = e.getBoundingClientRect().height
    for (let p = /** @type {Element | null} */ (e), i = 0; p && i < 200; p = p === held ? null : over(p), i++) { const x = p.getBoundingClientRect(); if (x.height <= 260 && x.height >= h) { h = x.height; best = p } }
    return best
  }
  /** @param {DOMRect} r */
  const edgeOf = (r) => {
    const x = r.left + r.width / 2
    if (r.width <= innerWidth * 0.3 && r.height > innerHeight * 0.5) return x < innerWidth / 2 ? 'left' : 'right'
    return r.top < 130 ? 'top' : r.bottom > innerHeight - 130 ? 'foot' : r.width >= innerWidth * 0.5 ? '' : r.left < 130 ? 'left' : r.right > innerWidth - 130 ? 'right' : ''
  }
  /** 1.5.1: what is held at an edge of the screen: each thing, the edge its bar was first seen at, and the bar @type {Map<Element, { edge: string, h: number, box: Element, held: Element, fixed: boolean, small: boolean, late: boolean, float: number }>} */
  const edges = new Map()
  /** 1.5.1: sticky strips that did not stick yet at the first look: were they on the screen? @type {Map<Element, boolean> | null} */
  let loose = null
  let floats = 0
  /** the page's header, as header() last found it @type {Element | null} */
  let head = null
  /** 1.5.1: what the pointer stands on before it goes to the next thing: that it leaves it is not that thing's answer @type {Element[]} */
  let stoodOn = []
  /** 1.5.1: looks of what the pointer is about to rest on @type {Map<Element, any>} */
  const looks = new Map()
  /** 1.5.1: what a script moved before the pointer came @type {Set<Element>} */
  let wasMoving = new Set()
  /** 1.5.1: what looked other under the pointer @type {{ e: Element, i: number, was: string, told: any }[]} */
  let changed = []
  const paintOf = (/** @type {CSSStyleDeclaration} */ cs) => ({ color: colour(cs.color), backgroundColor: colour(cs.backgroundColor), borderColor: colour(cs.borderTopColor), edge: cs.borderTopWidth !== '0px', under: /underline/.test(cs.textDecorationLine), shadow: cs.boxShadow !== 'none', opacity: round(Number(cs.opacity), 100), at: cs.transform + cs.translate + cs.scale, there: cs.display !== 'none' && cs.visibility !== 'hidden', w: cs.width })
  /** the element, and what is drawn before and after it @param {Element} e */
  const looksOf = (e) => [null, '::before', '::after'].map((p) => { const cs = getComputedStyle(e, p); return p && (cs.content === 'none' || cs.content === 'normal') ? null : paintOf(cs) })
  /** what an animation holds now @returns {Set<Element>} */
  const running = () => new Set(document.getAnimations().filter((a) => a.playState === 'running').map((a) => /** @type {any} */ (a.effect)?.target))
  g.__motion = {
    /** 1.5.1: what is held at each edge of the screen, and how much of it is seen now */
    bars() {
      const first = !loose, fresh = /** @type {Element[]} */ ([])
      loose ??= new Map()
      for (const h of document.querySelectorAll('body *')) {
        if (edges.size >= 160) break
        try {
          const cs = getComputedStyle(h), ps = cs.position
          if (ps !== 'fixed' && ps !== 'sticky') continue
          const hr = h.getBoundingClientRect()
          // a sticky block is a bar only when it is a strip across the page, and only once it sticks
          if (ps === 'sticky' ? hr.height > 260 || hr.width < innerWidth * 0.5 : windowOf(h, hr)) continue
          if (ps === 'sticky' && !stuck(cs, hr)) { if (first && hr.height > 0) loose.set(h, shown(h)); continue }
          // one that stood further down at first did not come in: it sticks there now. The header is told by itself, a heading of a section below with what sticks
          const late = loose.has(h)
          if (late && (!loose.get(h) || (head && (h.contains(head) || head.contains(h))))) continue
          for (const e of [h, ...h.querySelectorAll('*')].slice(0, 400)) {
            if (edges.has(e) || edges.size >= 160) continue
            const own = [...e.childNodes].some((c) => c.nodeType === 3 && (c.textContent || '').trim())
            if (!(own || /^(svg|img|button|input)$/i.test(e.tagName)) || over(e)?.closest('svg') || !shown(e) || under(e, h)) continue
            const r = e.getBoundingClientRect()
            if (r.height > 160 || r.width > innerWidth * 0.98) continue
            const box = boxOf(e, h, hr), b = box.getBoundingClientRect()
            edges.set(e, { edge: edgeOf(b), h: Math.round(b.height), box, held: h, fixed: ps === 'fixed' || top() < 50, small: b.width <= 160 && b.height <= 160, late, float: 0 })
            fresh.push(e)
          }
        } catch {}
      }
      /** @type {Record<string, { n: number, seen: number, h: number }>} */
      const out = {}
      // a small thing at the foot or a side with nothing beside it floats there: it is no bar. Settled when it is first seen
      const line = (/** @type {any} */ k) => { const b = k.box.getBoundingClientRect(); return k.edge === 'foot' ? b.top + b.height / 2 : b.left + b.width / 2 }
      const newly = fresh.map((e) => /** @type {any} */ (edges.get(e))).filter((k) => k.small && k.edge && k.edge !== 'top')
      const lone = newly.filter((k) => ![...edges.values()].some((o) => o.box !== k.box && !o.float && o.edge === k.edge && Math.abs(line(o) - line(k)) < 40))
      const by = new Map()
      for (const k of lone) { if (!by.has(k.box)) by.set(k.box, ++floats); k.float = by.get(k.box) }
      for (const [e, k] of edges) {
        if (!k.edge) continue
        const o = (out[k.float ? `float ${k.float}` : k.late ? `${k.edge} late` : k.edge] ??= { n: 0, seen: 0, h: 0 })
        o.n++; o.h = Math.max(o.h, k.h)
        try { if (e.isConnected && shown(e) && !under(e, k.held)) o.seen++ } catch {}
      }
      return out
    },
    /** 1.5.1: is anything on its way that a script did not already move before the pointer came? */
    moving: () => [...moved].some((m) => !wasMoving.has(m.e)),
    /** 1.5.1: a place away from the nth thing, where the pointer waits: nothing of a kind to answer there, where one can be found @param {number} n */
    away(n) {
      const t = targets?.[n]?.[1], [w, h] = [innerWidth, innerHeight]
      const free = [[3, h * 0.62], [w - 4, h * 0.62], [3, h - 4], [w - 4, h - 4], [3, 3], [w - 4, 3], [w / 2, h - 4], [w / 2, 3]].map(([x, y]) => { const e = document.elementFromPoint(x, y); return { x: Math.round(x), y: Math.round(y), on: !!t && !!e && (t.contains(e) || e.contains(t) && e !== document.body && e !== document.documentElement && e.getBoundingClientRect().height < h * 0.4), busy: !!e?.closest('a, button, header, nav, li, article, [role=button]') } })
      const p = free.find((x) => !x.on && !x.busy) ?? free.find((x) => !x.on) ?? free[0]
      return { x: p.x, y: p.y }
    },
    /** 1.5.1: how far the wheel may still turn before the page's foot */
    left: () => Math.round((win ? win.scrollHeight - win.clientHeight : document.documentElement.scrollHeight - innerHeight) - top()),
    /** 1.5.1: keeps the looks of the nth thing and of what is in it @param {number} n */
    peek(n) {
      looks.clear(); changed = []
      const t = targets?.[n]?.[1]
      wasMoving = new Set([...moved].map((m) => m.e))
      stoodOn = [...document.querySelectorAll('body :hover')].filter((e) => e.getBoundingClientRect().height < innerHeight * 0.4 && (!t || (!e.contains(t) && !t.contains(e))))
      if (t) for (const e of [t, ...t.querySelectorAll('*')].slice(0, 60)) looks.set(e, looksOf(e))
    },
    /** 1.5.1: a second look before the pointer comes: what has changed since, or is on its way, does so by itself */
    settle() { const on = running(); for (const [e, was] of looks) if (on.has(e) || JSON.stringify(looksOf(e)) !== JSON.stringify(was)) looks.delete(e) },
    /** 1.5.1: what looks other than before though nothing ran: it changed at once (told by back()); returns which moving things are inside @param {number} n */
    turned(n) {
      const t = targets?.[n]?.[1]
      changed = []
      if (!t) return []
      const ran = new Set(anims.filter((a) => a.phase === phase).map((a) => a.el)), on = running()
      for (const [e, was] of looks) {
        if (!e.isConnected || on.has(e) || ran.has(known.get(e)?.i) || changed.length >= 12) continue
        const is = looksOf(e)
        for (let i = 0; i < 3; i++) {
          const a = was[i], b = is[i]
          if (!a && !b) continue
          const paint = /** @type {Record<string, any>} */ ({}), does = /** @type {string[]} */ ([])
          if (!a || !b || a.there !== b.there) does.push(b?.there ? 'comes in' : 'goes')
          else {
            // an ink handed down from around it is told there, not here
            const above = i ? e : e === t ? null : over(e), had = above && looks.get(above)?.[0]
            const handed = above && (!had || (had.color === a.color && colour(getComputedStyle(above).color) === b.color))
            for (const p of /** @type {const} */ (['color', 'backgroundColor', 'borderColor'])) {
              if (a[p] === b[p] || !a[p] || !b[p] || (p === 'borderColor' && (!b.edge || (a[p] === a.color && b[p] === b.color))) || (p === 'color' && handed)) continue
              paint[p] = [a[p], b[p]]
            }
            if (a.under !== b.under) does.push(b.under ? 'gets an underline' : 'loses its underline')
            if (a.shadow !== b.shadow) does.push(b.shadow ? 'gets a shadow' : 'loses its shadow')
            if (Math.abs(a.opacity - b.opacity) > 0.05) does.push(b.opacity > a.opacity ? 'grows clearer' : 'fades')
            if (a.at !== b.at && !known.get(e)?.s.length) does.push('shifts')
            if (i && a.w !== b.w) does.push('grows')
          }
          if (Object.keys(paint).length || does.length) changed.push({ e, i, was: JSON.stringify(a), told: { own: e === t, kind: kindOf(e), pseudo: i > 0, paint, does } })
        }
      }
      return [...known].filter(([e]) => t.contains(e)).map(([, k]) => k.i)
    },
    /** 1.5.1: of what changed at once, what went back when the pointer left: the rest was not the pointer's doing */
    back: () => changed.filter((c) => c.e.isConnected && JSON.stringify(looksOf(c.e)[c.i]) === c.was).map((c) => c.told),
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
      return { x: Math.round((r?.left ?? 0) + 3), y: Math.round((r?.top ?? 0) + (r?.height ?? innerHeight) * 0.62), height: win ? win.scrollHeight : d.scrollHeight, view: win ? win.clientHeight : innerHeight, windowed: !!win }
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
        for (const e of document.querySelectorAll('a[href], svg a, button, [role=button], article, li')) {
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
    /** 1.5.1: where the nth thing is now: a page that glides may have moved it since @param {number} n */
    where(n) { const r = targets?.[n]?.[1].getBoundingClientRect(); return r ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } : null },
    holds(n) { return !!targets?.[n]?.[1].matches(':hover') },
    /** the header as it stands: is it there, how high, on what ground */
    header() {
      const all = [...document.querySelectorAll('header, [role=banner], nav')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > innerWidth * 0.5 && r.height > 20 && r.height < 260 })
      // 1.5.1: one far down the page heads a section, not the page
      const e = all.find((x) => { if (x.getBoundingClientRect().top > 400) return false; for (let p = x; p && p !== document.body; p = /** @type {Element} */ (p.parentElement)) if (/fixed|sticky/.test(getComputedStyle(p).position)) return true; return false }) ?? all.find((x) => x.getBoundingClientRect().top + top() < 400)
      if (!e) return null
      head = e
      const r = e.getBoundingClientRect()
      let ground = '', held = false, shadow = false, blur = false
      for (let p = /** @type {Element | null} */ (e); p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); held ||= /fixed|sticky/.test(cs.position); if (!ground && !/^rgba\(.*, 0\)$|^transparent$/.test(cs.backgroundColor)) ground = cs.backgroundColor; shadow ||= cs.boxShadow !== 'none'; blur ||= /blur/.test(cs.backdropFilter || '') }
      return { held, y: Math.round(top()), top: Math.round(r.top), h: Math.round(r.height), seen: r.bottom > 4 && r.top < innerHeight && Number(getComputedStyle(e).opacity) > 0.1, ground: colour(ground) ?? null, shadow, blur }
    },
    /** no more reading */
    stop() { on = false; watch.disconnect(); words.disconnect(); shifts?.disconnect() },
    /** R-04: called every few turns of the wheel: which large blocks stand still on the screen while the page moves, sticky or held by a script */
    stay() {
      const y = top(), all = document.querySelectorAll('body *')
      // 1.5.1: a small thing that sticks (a label, a heading) counts too: found once, by its style
      small ??= new Set([...all].slice(0, 4000).filter((e) => getComputedStyle(e).position === 'sticky' && !e.closest('header, nav, [role=banner]') && e.getBoundingClientRect().height >= 12 && e.getBoundingClientRect().height < innerHeight * 0.3 && e.getBoundingClientRect().width >= 40).slice(0, 40))
      for (let i = 0; i < Math.min(all.length, 4000); i++) {
        const e = all[i], r = e.getBoundingClientRect()
        if ((!small.has(e) && (r.height < innerHeight * 0.3 || r.width < 200)) || r.bottom < 0 || r.top > innerHeight) { const h = holds.get(e); if (h?.from !== undefined && h.to === undefined) h.to = Math.min(y, h.y); continue }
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
        out.push({ box: h.box, hold, top: Math.round(h.at), ...(small?.has(e) ? { small: true, kind: kindOf(e) } : {}) })
      }
      return out
    },
    take() {
      // 1.5.1: a strip with something held at the screen's edge in it is a bar, not a part of a section
      for (const [e, k] of known) if (!k.fixed && k.box[3] <= 260 && [...edges].some(([x, at]) => at.fixed && at.held.contains(e) && (e.contains(x) || x.contains(e)))) k.fixed = true
      return {
        v: 1, frames, took: now(), w: innerWidth, h: innerHeight, height: win ? win.scrollHeight : document.documentElement.scrollHeight, cut: { elements: cutEls, animations: cutAnims },
        els: els.map((k) => ({ ...k, s: k.s.length > 1 ? k.s : [] })), anims, scroll, marks,
        clocks: [...beats.values()].filter((b) => b.t.length >= 4 && b.t.slice(1).filter((t, i) => Math.abs(t - b.t[i] - 1000) < 260).length >= (b.t.length - 1) * 0.7).length, pushes,
        films: [...document.querySelectorAll('video')].slice(0, 80).filter((v) => (v.loop || v.autoplay) && (v.autoplay || !v.paused)).map((v) => { const r = v.getBoundingClientRect(); return { box: [r.left, r.top + top(), r.width, r.height].map((x) => round(x, 1)), loop: v.loop } }).filter((f) => f.box[2] > 40 && f.box[3] > 40),
        counts: [...counts.values()].filter((c) => c.n >= 5).map((c) => ({ ms: Math.round(c.to - c.from), at: Math.round(c.from), y: c.y })),
      }
    },
  }
})()
