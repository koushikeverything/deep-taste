// @ts-check
// Runs in the page, not in Node (1.4.5, A-09): some sites are one screen high and scroll inside a window of their own, so
// every measure of the page saw its first screen only. Here that window, and what it sits in, is let grow to its content, so
// the document scrolls as on any other site. The viewport keeps its size: a taller one would stretch each 100vh hero.
// Website runs only (lib/walk.mjs, lib/sweep.mjs, lib/site.mjs); a signed-in product is never touched.
// Called as (UNROLL)(off): off takes it away again and scrolls the window back. Returns the window's box as it stood
// [x, y, w, h], or null when the page scrolls by itself, has no such window, or does not keep its place when unrolled.
// The only change is how the tab draws the page: one stylesheet of its own and the marks it selects by, both removed by off
// (what stays till the next load: two names on window, the count of calls and the window already scrolled through).
// The window grows to 20000px at most, as far as page/settle.js scrolls: a list that draws rows as it grows is not let run on.
// Nothing is clicked, sent or stored. Plain JS, no Node APIs. Loaded by lib/page.mjs.
(async (off) => {
  const MARK = 'data-taste-unroll', KEY = '__tasteUnroll'
  const own = /** @type {any} */ (window), html = document.documentElement, body = document.body
  const turn = (own.__tasteTurn = (own.__tasteTurn || 0) + 1) // a later call, the one that takes it off included, ends this one
  const undo = () => {
    const had = own[KEY]
    if (had?.sheet) document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter((s) => s !== had.sheet)
    delete own[KEY]
    for (const e of [...document.querySelectorAll(`[${MARK}]`)]) e.removeAttribute(MARK)
    if (had?.win) had.win.scrollTop = +had.top || 0
  }
  undo() // one left by a command that failed is taken off first
  if (off || !body) return null
  const W = innerWidth, H = innerHeight
  if (html.scrollHeight > H * 1.15) return null
  const box = (/** @type {Element} */ e) => e.getBoundingClientRect()
  let win = /** @type {Element | null} */ (null), area = 0
  for (const e of [body, ...[...body.querySelectorAll('*')].slice(0, 12000)]) {
    // half a screen or more out of sight, in a box that is most of the screen
    if (e.scrollHeight - e.clientHeight < H * 0.5 || e.clientWidth < W * 0.5 || e.clientHeight < H * 0.5) continue
    if (!/^(auto|scroll|overlay)$/.test(getComputedStyle(e).overflowY) || e.matches('textarea, select, pre')) continue
    if (e.closest('dialog, [role=dialog], [role=alertdialog], [aria-modal=true], [aria-hidden=true], [inert]') || (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) continue
    const r = box(e)
    if (r.right <= 0 || r.left >= W || r.bottom <= 0 || r.top >= H) continue
    if (e.clientWidth * e.clientHeight > area) { win = e; area = e.clientWidth * e.clientHeight }
  }
  if (!win) return null
  const scroller = win, top = scroller.scrollTop
  const to = (/** @type {number} */ y) => scroller.scrollTo({ top: y, behavior: 'instant' })
  // blocks that appear on the window's own scroll would wait for ever: it is scrolled through once per load
  if (own.__tasteThrough !== scroller) {
    own.__tasteThrough = scroller
    for (let y = 0; y < Math.min(scroller.scrollHeight, 20000); y += scroller.clientHeight * 0.8) { to(y); await new Promise((r) => setTimeout(r, 110)); if (own.__tasteTurn !== turn) return null }
  }
  to(0)
  await new Promise((r) => setTimeout(r, 60))
  if (own.__tasteTurn !== turn) return null
  const at = box(scroller), was = [at.left, at.top, at.width, at.height].map(Math.round)
  /** the window and what it sits in, innermost first @type {Element[]} */
  const chain = []
  for (let e = /** @type {Element | null} */ (scroller); e; e = e.parentElement) chain.push(e)
  const before = chain.map((e) => {
    const s = getComputedStyle(e), r = box(e)
    // a shift of the page's own (translate: -50% -50%), in px: a share of the height would grow with the box
    const t = s.translate && s.translate !== 'none' ? s.translate.split(' ') : []
    const px = (/** @type {string | undefined} */ v, /** @type {number} */ of) => (v ? (/%$/.test(v) ? (parseFloat(v) / 100) * of : parseFloat(v)) || 0 : 0)
    return { left: r.left, top: r.top, width: r.width, height: r.height, placed: /^(fixed|absolute)$/.test(s.position), fixed: s.position === 'fixed', x: parseFloat(s.left) || 0, y: parseFloat(s.top) || 0, shift: [px(t[0], r.width), px(t[1], r.height)], root: e === html || e === body, own: e !== html && s.display === 'block' && s.overflowY !== 'visible' }
  })
  // a block sized by the window (a first screen at height: 100%) keeps the size it had
  const sized = [...scroller.querySelectorAll('*')].slice(0, 8000).map((e) => ({ e, h: box(e).height })).filter((x) => x.h >= 40)
  const sheet = new CSSStyleSheet()
  chain.forEach((e, i) => e.setAttribute(MARK, String(i)))
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  own[KEY] = { sheet, win: scroller, top }
  const MOST = 20000
  const more = Math.min(MOST, scroller.scrollHeight) + (at.height - scroller.clientHeight) - at.height
  const move = chain.map(() => [0, 0]), kept = /** @type {string[]} */ ([])
  const write = () => sheet.replaceSync(chain.map((_, i) => {
    const b = before[i], [x, y] = [b.shift[0] + move[i][0], b.shift[1] + move[i][1]]
    return `[${MARK}="${i}"][${MARK}]{height:auto!important;min-height:${Math.ceil(b.height + more)}px!important;max-height:${i ? 'none' : MOST + 'px'}!important;box-sizing:border-box!important;${i ? 'overflow-x:clip!important;overflow-y:visible!important' : 'overflow:clip!important'};transition:none!important;contain:none!important;`
      + (b.own ? 'display:flow-root!important;' : '') // it kept its children's margins in while it scrolled, and still does
      + (b.root ? '' : `width:${b.width}px!important;min-width:0!important;max-width:none!important;flex:none!important;`)
      + (b.placed && !b.root ? `${b.fixed ? 'position:absolute!important;' : ''}inset:${b.y}px auto auto ${b.x}px!important;` : '')
      + (x || y ? `translate:${x}px ${y}px!important;` : '') + '}'
  }).join('') + kept.join(''))
  write()
  // read first, marked after: a block that shrank with its parent had its own height too
  sized.filter(({ e, h }) => !e.hasAttribute(MARK) && box(e).height < h * 0.9).slice(0, 3000).forEach(({ e, h }, i) => { e.setAttribute(MARK, 'k' + i); kept.push(`[${MARK}="k${i}"]{min-height:${Math.round(h)}px!important;box-sizing:border-box!important}`) })
  if (kept.length) write()
  // a window centred by a transform, a margin or its row moves as it grows: put back where it stood, outermost first
  for (let i = chain.length - 1; i >= 0; i--) {
    if (before[i].root) continue
    const r = box(chain[i]), dx = Math.round(before[i].left - (r.left + scrollX)), dy = Math.round(before[i].top - (r.top + scrollY))
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) { move[i] = [dx, dy]; write() }
  }
  const now = box(scroller)
  // it did not take, or the window is not where it stood: the page is measured as before
  if (html.scrollHeight <= H * 1.15 || Math.abs(now.left + scrollX - at.left) > 2 || Math.abs(now.top + scrollY - at.top) > 2 || Math.abs(now.width - at.width) > 2) { undo(); return null }
  return was
})
