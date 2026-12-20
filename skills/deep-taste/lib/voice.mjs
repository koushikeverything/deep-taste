// @ts-check
// loop 4 U7 (R-10, W6, W7): the site's voice as measured patterns. Input: text blocks by role (from
// page/copy.js). Output: counts, shares and lengths only. No sentence, phrase or word of the input is
// ever returned: every string in the output is one of this module's own labels.

/** @typedef {{ role: 'heading' | 'body' | 'cta' | 'eyebrow', text: string, level?: number }} Block */

// Imperative verbs that open calls to action (lower case). A CTA whose first word is one of these is "verb-first".
const VERBS = new Set('add apply ask book browse build buy call change chat check choose claim compare configure connect contact continue create customise customize deploy design discover download drive enroll enter experience explore find follow get give go grab hire install join jump launch learn let list listen log make manage meet migrate move open order pick plan play preview read register request reserve save schedule see select sell send set share shop show sign skip speak start stay subscribe support switch take talk tell test track transform try unlock upgrade use view visit watch work write'.split(' '))
const SMALL = new Set('a an and as at but by for from in into of on or over the to up via with vs'.split(' '))

const tokens = (/** @type {string} */ s) => String(s).match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu)?.map((w) => w.replace(/[.]+$/, '')) ?? []
const letters = (/** @type {string} */ s) => String(s).replace(/[^\p{L}]/gu, '')
const r2 = (/** @type {number} */ n) => Math.round(n * 100) / 100
const share = (/** @type {number} */ n, /** @type {number} */ of) => (of ? r2(n / of) : 0)
/** @param {number[]} xs */
const stats = (xs) => {
  if (!xs.length) return { mean: 0, median: 0, p90: 0, max: 0 }
  const s = [...xs].sort((a, b) => a - b)
  return { mean: r2(xs.reduce((a, b) => a + b, 0) / xs.length), median: s[Math.floor((s.length - 1) / 2)], p90: s[Math.min(s.length - 1, Math.ceil(s.length * 0.9) - 1)], max: s[s.length - 1] }
}

/**
 * The case style of one text: upper, lower, title (most longer words capitalised) or sentence (only the first).
 * @param {string} text @returns {'upper' | 'lower' | 'title' | 'sentence' | 'mixed' | null}
 */
export function caseOf(text) {
  const l = letters(text)
  if (l.length < 2) return null
  if (l === l.toUpperCase() && l !== l.toLowerCase()) return 'upper'
  if (l === l.toLowerCase()) return 'lower'
  const ws = tokens(text).filter((w) => /^\p{L}/u.test(w))
  if (!ws.length) return null
  const cap = (w) => /^\p{Lu}/u.test(w)
  const rest = ws.slice(1)
  const big = rest.filter((w) => !SMALL.has(w.toLowerCase()))
  if (!rest.length) return cap(ws[0]) ? 'sentence' : 'lower'
  const bigCaps = big.filter(cap).length
  if (cap(ws[0]) && big.length >= 1 && bigCaps / big.length >= 0.7) return 'title'
  // sentence case allows a few capitalised names after the first word
  if (cap(ws[0]) && rest.filter(cap).length / rest.length <= 0.34) return 'sentence'
  return 'mixed'
}

/** @param {string[]} texts */
const caseMix = (texts) => {
  /** @type {Record<string, number>} */
  const n = { sentence: 0, title: 0, upper: 0, lower: 0, mixed: 0 }
  let total = 0
  for (const t of texts) {
    const c = caseOf(t)
    if (!c) continue
    n[c]++
    total++
  }
  const shares = Object.fromEntries(Object.entries(n).map(([k, v]) => [k, share(v, total)]))
  const main = total ? Object.entries(n).sort((a, b) => b[1] - a[1])[0][0] : null
  return { main, shares }
}
const ending = (/** @type {string[]} */ texts) => {
  const n = texts.length
  return {
    period: share(texts.filter((t) => /\.\s*$/.test(t)).length, n),
    question: share(texts.filter((t) => /\?\s*$/.test(t)).length, n),
    exclamation: share(texts.filter((t) => /!\s*$/.test(t)).length, n),
    none: share(texts.filter((t) => /[\p{L}\p{N}"'’”)]\s*$/u.test(t)).length, n),
  }
}
const sentencesOf = (/** @type {string} */ t) => String(t).split(/(?<=[.!?…])\s+(?=[\p{Lu}\p{N}"“'‘(])/u).map((s) => s.trim()).filter((s) => tokens(s).length > 0)

/**
 * R-10: the voice as patterns. Every value is a count, a share (0–1), a length in words, or one of
 * this module's labels; never the page's words.
 * @param {Block[]} blocks
 */
export function voice(blocks) {
  const by = (/** @type {Block['role']} */ r) => blocks.filter((b) => b && b.role === r && typeof b.text === 'string').map((b) => String(b.text).slice(0, 300))
  const heads = by('heading'), body = by('body'), ctas = by('cta'), brows = by('eyebrow')
  const sentences = body.flatMap(sentencesOf)
  const lower = (/** @type {string} */ t) => t.toLowerCase()
  const all = [...heads, ...body, ...ctas, ...brows]
  const has = (/** @type {RegExp} */ re, /** @type {string[]} */ xs) => xs.filter((t) => re.test(t)).length
  const firstWord = (/** @type {string} */ t) => lower(tokens(t)[0] ?? '')
  return {
    headings: {
      count: heads.length,
      case: caseMix(heads),
      words: stats(heads.map((t) => tokens(t).length)),
      ending: ending(heads),
      secondPerson: share(has(/\b(you|your|you're|yours)\b/i, heads), heads.length),
    },
    body: {
      count: body.length,
      sentences: sentences.length,
      sentenceWords: stats(sentences.map((s) => tokens(s).length)),
      blockWords: stats(body.map((t) => tokens(t).length)),
      secondPerson: share(has(/\b(you|your|you're|yours)\b/i, body), body.length),
      firstPersonPlural: share(has(/\b(we|our|us|we're)\b/i, body), body.length),
    },
    ctas: {
      count: ctas.length,
      case: caseMix(ctas),
      words: stats(ctas.map((t) => tokens(t).length)),
      verbFirst: share(ctas.filter((t) => VERBS.has(firstWord(t))).length, ctas.length),
      firstPerson: share(has(/\b(my|me|i'm|i am)\b/i, ctas), ctas.length),
      secondPerson: share(has(/\b(you|your)\b/i, ctas), ctas.length),
      free: share(has(/\bfree\b/i, ctas), ctas.length),
      arrow: share(has(/[→›»↗➔]|->/, ctas), ctas.length),
    },
    eyebrows: {
      count: brows.length,
      perHeading: share(brows.length, heads.length),
      case: caseMix(brows),
      words: stats(brows.map((t) => tokens(t).length)),
    },
    numbers: {
      blocks: share(has(/\d/, all), all.length),
      percent: has(/\d\s?%/, all),
      currency: has(/[$€£¥₹]\s?\d|\d\s?(€|£|USD|EUR)/, all),
      multiplier: has(/\b\d+(\.\d+)?\s?[x×]\b/i, all),
      large: has(/\b\d[\d,.]*\s?([kKmMbB]\b|\+|million|billion)/, all),
      inHeadings: share(has(/\d/, heads), heads.length),
    },
    proof: {
      quoted: has(/^[\s"“«'‘]/, body),
    },
  }
}
