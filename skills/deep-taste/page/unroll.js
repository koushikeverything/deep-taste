// @ts-check
// Runs in the page, not in Node (1.4.5, A-09): some sites are one screen high and scroll inside a window of their own, so
// every measure of the page saw its first screen only. Here that window, and what it sits in, is let grow to its content, so
// the document scrolls as on any other site. The viewport keeps its size: a taller one would stretch each 100vh hero.
// Website runs only (lib/walk.mjs, lib/sweep.mjs, lib/site.mjs); a signed-in product is never touched.
// Called as (UNROLL)(off): off takes it away again, exactly as it was. Returns the window's box as it stood
// [x, y, w, h], or null when the page scrolls by itself, has no such window, or a box is open over it.
// The only change is how the tab draws the page: one stylesheet of its own and the marks it selects by, both removed by off.
// Nothing is clicked, sent or stored. Plain JS, no Node APIs. Loaded by lib/page.mjs.
((off) => {
  const MARK = 'data-taste-unroll', KEY = '__tasteUnroll'
  const html = document.documentElement, body = document.body
  const undo = () => {
    const had = /** @type {any} */ (window)[KEY]
    if (had) document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter((s) => s !== had)
    delete (/** @type {any} */ (window)[KEY])
    for (const e of [...document.querySelectorAll(`[${MARK}]`)]) e.removeAttribute(MARK)
  }
  if (off) { undo(); return null }
  if (!body || /** @type {any} */ (window)[KEY]) return null
  const W = innerWidth, H = innerHeight
  if (Math.max(html.scrollHeight, html === document.scrollingElement ? 0 : body.scrollHeight) > H * 1.15) return null
  const box = (/** @type {Element} */ e) => e.getBoundingClientRect()
  let win = null, area = 0
  for (const e of [body, ...[...body.querySelectorAll('*')].slice(0, 12000)]) {
    // half a screen or more out of sight, in a box that is most of the screen
    if (e.scrollHeight - e.clientHeight < H * 0.5 || e.clientWidth < W * 0.5 || e.clientHeight < H * 0.5) continue
    if (!/^(auto|scroll|overlay)$/.test(getComputedStyle(e).overflowY) || e.matches('textarea, select, pre')) continue
    if (e.closest('dialog, [aria-modal=true], [aria-hidden=true], [inert]') || (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) continue
    const r = box(e)
    if (r.right <= 0 || r.left >= W || r.bottom <= 0 || r.top >= H) continue
    if (e.clientWidth * e.clientHeight > area) { win = e; area = e.clientWidth * e.clientHeight }
  }
  if (!win) return null
  win.scrollTop = 0
  const at = box(win), was = [at.left, at.top, at.width, at.height].map(Math.round)
  /** the window and what it sits in, innermost first @type {Element[]} */
  const chain = []
  for (let e = /** @type {Element | null} */ (win); e; e = e.parentElement) chain.push(e)
  const before = chain.map((e) => { const s = getComputedStyle(e); return { top: box(e).top, height: box(e).height, pos: s.position } })
  // a block sized by the window (a first screen at height: 100%) keeps the size it had
  const sized = [...win.querySelectorAll('*')].slice(0, 400).map((e) => ({ e, h: box(e).height })).filter((x) => x.h >= win.clientHeight * 0.5)
  const sheet = new CSSStyleSheet()
  chain.forEach((e, i) => e.setAttribute(MARK, String(i)))
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  ;/** @type {any} */ (window)[KEY] = sheet
  const full = win.scrollHeight + (box(win).height - win.clientHeight), more = full - before[0].height
  const move = chain.map(() => 0), kept = new Map()
  const write = () => sheet.replaceSync(chain.map((e, i) => {
    const b = before[i], root = e === html || e === body
    return `[${MARK}="${i}"][${MARK}]{height:auto!important;min-height:${Math.ceil(b.height + more)}px!important;max-height:none!important;box-sizing:border-box!important;overflow-x:clip!important;overflow-y:visible!important;transition:none!important;contain:none!important;`
      + (b.pos === 'fixed' || b.pos === 'absolute' ? `${b.pos === 'fixed' ? 'position:absolute!important;' : ''}bottom:auto!important;top:${tops[i]}px!important;` : '')
      + (!root && b.pos !== 'fixed' && b.pos !== 'absolute' ? 'flex-shrink:0!important;' : '')
      + (move[i] ? `translate:0 ${move[i]}px!important;` : '') + '}'
  }).join('') + [...kept].map(([k, h]) => `[${MARK}="${k}"]{min-height:${h}px!important}`).join(''))
  /** where a placed box stands in the box it is placed in: its own used top, which holds while that box grows downwards */
  const tops = chain.map((e) => parseFloat(getComputedStyle(e).top) || 0)
  write()
  sized.forEach(({ e, h }, i) => { if (box(e).height < h * 0.8 && !e.hasAttribute(MARK)) { e.setAttribute(MARK, 'k' + i); kept.set('k' + i, Math.round(h)) } })
  if (kept.size) write()
  // a window centred by a transform or by its row moves up as it grows: put back where it stood, outermost first
  for (let i = chain.length - 3; i >= 0; i--) {
    const d = Math.round(before[i].top - (box(chain[i]).top + scrollY))
    if (Math.abs(d) > 1) { move[i] = d; write() }
  }
  if (html.scrollHeight <= H * 1.15) { undo(); return null } // it did not take: the page is measured as before
  return was
})
