// @ts-check
// loop 4 U2 (R-03, F-07): a section's type from the features page/sections.js measured. The type is a
// suggestion: the agent confirms it by looking at the section's crop, as it does when naming icons.
// Rules are ordered; the first that holds wins. A section no rule fits is `other`, with a one-line
// reason built from its measures (never from page text, which the features do not carry).

/** The shared vocabulary (R-03). */
export const SECTION_TYPES = /** @type {const} */ (['hero', 'logo-wall', 'feature-grid', 'bento', 'showcase', 'testimonials', 'stats', 'pricing', 'faq', 'cta-band', 'product-grid', 'product-detail', 'article-body', 'blog-list', 'newsletter', 'footer', 'other'])

/**
 * @typedef {{ index: number, first?: boolean, of: number, landmark: string | null, top: number, heightRatio: number,
 *   headings: number, levels: Record<string, number>, questions: number, maxFont: number,
 *   words: number, paragraphs: number, longParagraphs: number, article: boolean,
 *   images: number, mediaShare: number, mediaPlace: string | null, logoRow: number, prices: number,
 *   cards: number, cardsWith: { img: number, price: number, time: number, heading: number, quote: number, avatar: number },
 *   stats: number, quotes: number, details: number, expanded: number, forms: number, email: number, inputs: number,
 *   buyForm: boolean, buttons: number, links: number, linkColumns: number, legal: boolean }} Features
 * @typedef {{ columns: number, rows: number, items: number, bento: boolean } | null} Grid
 * @typedef {{ type: typeof SECTION_TYPES[number], confidence: number, reason: string }} Typed
 */

/**
 * @param {Features} f the section's features
 * @param {{ grid?: Grid, viewportH?: number }} [ctx] the section's grid (from sections.js) and the viewport height
 * @returns {Typed}
 */
export function classify(f, ctx = {}) {
  const g = ctx.grid ?? null
  const vh = ctx.viewportH ?? 900
  const c = f.cardsWith ?? { img: 0, price: 0, time: 0, heading: 0, quote: 0, avatar: 0 }
  const last = f.index === f.of - 1
  const firstScreen = f.top < vh * 0.5
  /** @type {[boolean, Typed['type'], number, string][]} */
  const rules = [
    [f.landmark === 'footer', 'footer', 0.95, 'the footer landmark'],
    [last && f.linkColumns >= 2 && f.legal, 'footer', 0.8, `last block, ${f.linkColumns} link columns and a legal line`],
    [f.buyForm && f.prices >= 1 && f.images >= 1, 'product-detail', 0.85, 'a price, pictures and a form with options and a submit'],
    [(f.first ?? f.index === 0) && firstScreen && (f.levels['1'] >= 1 || f.maxFont >= 40) && !f.buyForm && !f.article, 'hero', f.levels['1'] ? 0.9 : 0.7, `first section in the first screen, ${f.levels['1'] ? 'an h1' : `text at ${f.maxFont}px`}`],
    [f.article && f.longParagraphs >= 3, 'article-body', 0.85, `${f.paragraphs} paragraphs, ${f.longParagraphs} of them long`],
    [c.price >= 3 && c.img >= 3, 'product-grid', 0.85, `${c.price} cards with a picture and a price`],
    [f.prices >= 2 && f.cards >= 2 && c.price >= 2, 'pricing', 0.85, `${c.price} plan cards with prices`],
    [f.details >= 3 || (f.expanded >= 3 && f.questions >= 2) || f.questions >= 4, 'faq', f.details >= 3 ? 0.9 : 0.75, f.details >= 3 ? `${f.details} disclosure items` : `${f.questions} question headings or toggles`],
    [f.logoRow >= 4 && f.words <= f.logoRow * 4 + 20 && f.headings <= 1, 'logo-wall', 0.85, `a row of ${f.logoRow} small same-height pictures`],
    [f.quotes >= 2 || (c.quote >= 2 && c.avatar >= 1) || (f.quotes >= 1 && c.avatar >= 1), 'testimonials', f.quotes >= 2 ? 0.85 : 0.7, f.quotes >= 2 ? `${f.quotes} quotes` : `${c.quote} quote cards with avatars`],
    [f.stats >= 3 && f.words <= f.stats * 8 + 30, 'stats', 0.8, `${f.stats} large numbers`],
    [f.email >= 1 && f.forms >= 1 && f.inputs <= 3 && f.heightRatio < 0.8, 'newsletter', 0.85, 'a short form with an email field'],
    // 1.4.4: a carousel's slides are pictures with a heading and a link, as a list of posts is
    [f.first === true && firstScreen && f.mediaShare >= 0.6 && f.heightRatio >= 0.4 && f.headings >= 1 && f.article !== true, 'hero', 0.65, `first section in the first screen, a heading on a picture over ${Math.round(f.mediaShare * 100)}% of it`],
    [c.time >= 3 || (c.img >= 3 && c.heading >= 3 && c.price === 0 && f.links >= 3 && f.cards >= 3 && f.landmark !== 'footer' && f.paragraphs <= f.cards), 'blog-list', c.time >= 3 ? 0.85 : 0.6, c.time >= 3 ? `${c.time} cards with a date` : `${c.img} linked cards with a picture and a heading`],
    [!!g && g.bento, 'bento', 0.8, `a grid of ${g?.items} tiles with mixed spans`],
    [!!g && g.columns >= 2 && f.cards >= 3 && c.heading >= 3, 'feature-grid', 0.8, `${f.cards} cards in ${g?.columns} columns, each with a heading`],
    [f.mediaShare >= 0.2 && f.images <= 3 && f.headings >= 1 && f.headings <= 3, 'showcase', 0.7, `one large picture (${Math.round(f.mediaShare * 100)}% of the section) beside or under a heading`],
    [f.headings >= 1 && f.headings <= 2 && f.buttons >= 1 && f.buttons <= 3 && f.words <= 45 && f.images <= 1 && f.heightRatio <= 0.7, 'cta-band', 0.75, `a short band: a heading and ${f.buttons} button${f.buttons > 1 ? 's' : ''}`],
    [(f.first ?? f.index === 0) && firstScreen && f.headings >= 1, 'hero', 0.55, 'first section in the first screen'],
    // A-09: shapes that fell through to `other` on real sites
    [(f.first ?? f.index === 0) && firstScreen && f.mediaShare >= 0.6 && f.heightRatio >= 0.5, 'hero', 0.6, `first section in the first screen, a picture on ${Math.round(f.mediaShare * 100)}% of it`],
    [f.cards >= 12 && c.img >= f.cards * 0.9 && f.words <= f.cards / 2 && f.headings <= 1, 'logo-wall', 0.65, `${f.cards} picture tiles with almost no text`],
    [f.mediaShare >= 0.25 && f.images <= 4 && f.headings <= 2 && f.words >= 3 && f.words <= 90 && (f.headings >= 1 || f.maxFont >= 24), 'showcase', 0.55, `a large picture (${Math.round(f.mediaShare * 100)}% of the section) with a short text`],
    [f.maxFont >= 40 && f.words <= 20 && f.links >= 1 && f.links <= 3 && f.images === 0 && f.heightRatio <= 0.7, 'cta-band', 0.6, `a short statement at ${f.maxFont}px and ${f.links} link${f.links > 1 ? 's' : ''}`],
  ]
  for (const [hit, type, confidence, reason] of rules) if (hit) return { type, confidence, reason }
  const bits = [`${f.headings} heading${f.headings === 1 ? '' : 's'}`, `${f.words} words`, `${f.images} picture${f.images === 1 ? '' : 's'}`, g ? `${g.columns} columns` : 'no grid', `${Math.round(f.heightRatio * 100)}% of a screen tall`]
  return { type: 'other', confidence: 0.3, reason: `fits no type: ${bits.join(', ')}` }
}

/**
 * Types every section of a sections.js result, in place of nothing: returns a new array of the sections
 * with `type`, `confidence` and `reason` added.
 * @template {{ features: Features, grid?: Grid }} S
 * @param {{ sections: S[], page?: { viewport?: number[] } }} result
 * @returns {(S & Typed)[]}
 */
export function classifyAll(result) {
  const vh = result.page?.viewport?.[1] ?? 900
  return result.sections.map((s) => ({ ...s, ...classify(s.features, { grid: s.grid ?? null, viewportH: vh }) }))
}
