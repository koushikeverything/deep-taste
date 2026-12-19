// @ts-check
// loop 4 U7 (R-11): light quality signals from page/quality.js's raw read: the contrast of the main
// text pairs (WCAG 2 relative luminance), font files, image formats and the share of the page that is drawn.

/** @param {string} hex #rrggbb @returns {number} WCAG relative luminance */
export function luminance(hex) {
  const m = String(hex).match(/^#([0-9a-f]{6})/i)
  if (!m) return NaN
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG 2 contrast ratio of two #rrggbb colours, rounded to 2 places. @param {string} a @param {string} b */
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
}

/** large text in WCAG terms: 24px and up, or 18.66px (14pt) bold and up */
const isLarge = (/** @type {number} */ size, /** @type {number} */ weight) => size >= 24 || (size >= 18.66 && weight >= 700)

/**
 * @param {{ pairs?: { role: string, fg: string, bg: string, size: number, weight: number, count: number }[],
 *   fonts?: { files: string[], faces: number }, images?: string[], drawn?: { area: number, firstScreen: number },
 *   focus?: { rules: number } | null }} raw page/quality.js's result
 */
export function quality(raw) {
  const contrastRows = (raw.pairs ?? []).map((p) => {
    const ratio = contrast(p.fg, p.bg)
    const large = isLarge(p.size, p.weight)
    const level = ratio >= (large ? 4.5 : 7) ? 'AAA' : ratio >= (large ? 3 : 4.5) ? 'AA' : 'fail'
    return { role: p.role, fg: p.fg, bg: p.bg, ratio, large, level, count: p.count }
  })
  /** @type {Record<string, number>} */
  const fontFormats = {}
  for (const f of raw.fonts?.files ?? []) fontFormats[f] = (fontFormats[f] ?? 0) + 1
  /** @type {Record<string, number>} */
  const imageFormats = {}
  for (const f of raw.images ?? []) imageFormats[f] = (imageFormats[f] ?? 0) + 1
  const imgs = (raw.images ?? []).length
  const modern = (raw.images ?? []).filter((f) => /^(webp|avif|svg|jxl)$/.test(f)).length
  return {
    contrast: contrastRows,
    failing: contrastRows.filter((r) => r.level === 'fail').map((r) => r.role),
    fontFiles: (raw.fonts?.files ?? []).length,
    fontFormats,
    faces: raw.fonts?.faces ?? 0,
    imageFormats,
    modernImages: imgs ? Math.round((modern / imgs) * 100) / 100 : null,
    drawn: raw.drawn ?? { area: 0, firstScreen: 0 },
    focusRules: raw.focus ? raw.focus.rules : null,
  }
}
