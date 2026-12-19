// @ts-check
// loop 4 U3 (R-02): the breakpoint table, from what lib/sweep.mjs measured. Between each pair of neighbouring
// widths it compares: grid columns per section type, the header nav (links or a menu button), sections shown
// or hidden, section order, <picture> and srcset source swaps, and type sizes that step (a role whose fit is
// piecewise; a fluid role changes at every width and is not a step). A change is placed at the authored
// @media breakpoint between the two widths when there is one (the largest such), else at the wider width
// where it was first seen. Every string in a row is built here from section types, role names and numbers:
// no page text.

/** @typedef {{ width: number, from: number, to: number, authored: number[], changes: string[] }} Row */
/** an authored size that changes with the viewport or a container by itself */
const FLUID = /\d(?:vw|vi|vh|vmin|vmax|svw|lvw|dvw|cqw|cqi|cqmin|cqmax)\b|clamp\(|min\(|max\(|calc\(/

/** @param {any} nav */
const navState = (nav) => (!nav ? 'none' : nav.menuButton && nav.links <= 2 ? 'menu' : nav.menuButton ? 'links+menu' : nav.links >= 1 ? 'links' : 'none')
/** @param {any} at one width of a sweep */
function summary(at) {
  const secs = (at.sections ?? []).filter((/** @type {any} */ s) => s && s.type)
  /** @type {Map<string, number>} */
  const cols = new Map()
  for (const s of secs) cols.set(s.type, Math.max(cols.get(s.type) ?? 0, s.grid?.columns ?? 1))
  return {
    nav: navState(at.nav),
    links: at.nav?.links ?? 0,
    cols,
    order: secs.map((/** @type {any} */ s) => s.type),
    pictures: new Map((at.pictures ?? []).map((/** @type {any} */ p) => [p.i, p.shown ? p.src : null])),
    footerCols: at.footer?.columns ?? null,
  }
}
/** @param {string[]} xs */
const counts = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), /** @type {Map<string, number>} */ (new Map()))

/**
 * @param {{ at: any[], fluid?: { breakpoints?: number[], roles?: Record<string, { fit?: any, authored?: any, sizes?: { width: number, px: number }[] }> } | null }} sw a sweep
 * @returns {{ authored: number[], rows: Row[] }}
 */
export function breakpoints(sw) {
  const at = [...(sw.at ?? [])].sort((a, b) => a.width - b.width)
  const authoredAll = [...new Set((sw.fluid?.breakpoints ?? []).filter((b) => Number.isFinite(b) && b > 0))].sort((a, b) => a - b)
  /** @type {Row[]} */
  const rows = []
  for (let i = 1; i < at.length; i++) {
    const lo = at[i - 1], hi = at[i]
    const a = summary(lo), b = summary(hi)
    /** @type {string[]} */
    const changes = []
    if (a.nav !== b.nav) changes.push(`nav: ${a.nav}${a.nav.includes('links') ? ` (${a.links})` : ''} → ${b.nav}${b.nav.includes('links') ? ` (${b.links})` : ''}`)
    for (const t of new Set([...a.cols.keys(), ...b.cols.keys()])) {
      const x = a.cols.get(t), y = b.cols.get(t)
      if (x !== undefined && y !== undefined && x !== y) changes.push(`${t}: ${x} → ${y} column${y === 1 ? '' : 's'}`)
    }
    if (a.footerCols !== null && b.footerCols !== null && a.footerCols !== b.footerCols && !a.cols.has('footer')) changes.push(`footer: ${a.footerCols} → ${b.footerCols} link columns`)
    const ca = counts(a.order), cb = counts(b.order)
    const shown = [...cb].filter(([t, n]) => n > (ca.get(t) ?? 0)).map(([t, n]) => (n - (ca.get(t) ?? 0) > 1 ? `${t} ×${n - (ca.get(t) ?? 0)}` : t))
    const hidden = [...ca].filter(([t, n]) => n > (cb.get(t) ?? 0)).map(([t, n]) => (n - (cb.get(t) ?? 0) > 1 ? `${t} ×${n - (cb.get(t) ?? 0)}` : t))
    if (shown.length) changes.push(`sections shown: ${shown.join(', ')}`)
    if (hidden.length) changes.push(`sections hidden: ${hidden.join(', ')}`)
    if (!shown.length && !hidden.length && a.order.join(' ') !== b.order.join(' ')) changes.push(`section order: ${a.order.join(', ')} → ${b.order.join(', ')}`)
    let swaps = 0
    for (const [k, src] of b.pictures) if (a.pictures.has(k) && src && a.pictures.get(k) && src !== a.pictures.get(k)) swaps++
    if (swaps) changes.push(`picture source swapped: ${swaps} image${swaps === 1 ? '' : 's'}`)
    for (const [role, r] of Object.entries(sw.fluid?.roles ?? {})) {
      // a step: the authored size is a fixed value (set again under @media), or no single clamp fits the sizes
      const written = r?.authored?.['font-size']?.resolved
      const step = written ? !FLUID.test(String(written)) : !!r?.fit && r.fit.value === null
      if (!step) continue
      const x = r.sizes?.find((s) => s.width === lo.width)?.px, y = r.sizes?.find((s) => s.width === hi.width)?.px
      if (x !== undefined && y !== undefined && Math.abs(x - y) > 1) changes.push(`${role} size: ${x}px → ${y}px`)
    }
    if (!changes.length) continue
    const between = authoredAll.filter((p) => p > lo.width && p <= hi.width)
    rows.push({ width: between.length ? between[between.length - 1] : hi.width, from: lo.width, to: hi.width, authored: between, changes })
  }
  return { authored: authoredAll, rows }
}
