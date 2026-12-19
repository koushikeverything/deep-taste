// @ts-check
// Runs in the page, not in Node: a consent banner covers the page in every screenshot. T8: decline it
// when the banner has a decline button; otherwise hide it with CSS. Never accept, and never click
// anything outside the banner.
// P2-5: a click goes only to a real cookie banner: its container's id, class or aria-label names
// cookie, consent or GDPR, or a known consent platform (OneTrust, Cookiebot, Didomi, Usercentrics,
// TrustArc, Quantcast), and its text says "cookie" or "consent". Anything else (a sticky "Time
// tracking" bar with Approve and Reject) is only hidden. With hideOnly (a session already signed
// in), nothing is ever clicked: banners are hidden.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and called as (CONSENT)(hideOnly) through Runtime.evaluate.
// Returns '' (no banner), 'declined: <button text>' or 'hid a consent banner'.
// Loop 4 W4 (R-09): with measure, the first banner's style is read BEFORE anything is declined or hidden,
// and the call returns { result, banner }: its box, place, fill, ink, radius, shadow, padding, type and up to
// four buttons' styles. No text is kept but each button's label, capped at 60 characters. Nothing is accepted.
((hideOnly, measure) => {
  // P2-5: not "tracking" alone: time tracking is a product feature, not a banner
  const WORDS = /cookie|consent|gdpr|rgpd|privacy|datenschutz|confidentialit/i
  const reject = /^(reject|reject all|decline|deny|refuse|necessary only|only necessary|essential only|refuser|tout refuser|ablehnen|alle ablehnen|rechazar|rifiuta|rejeitar|weigeren)\b/i
  const shown = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
  const layered = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.position === 'fixed' || cs.position === 'sticky') return true
    }
    return false
  }
  const named = (el) => WORDS.test(`${el.id} ${typeof el.className === 'string' ? el.className : ''} ${el.getAttribute('aria-label') || ''}`)
  // a banner: a layer (fixed or sticky, or a dialog) about cookies or consent, not the page's own header
  const candidates = [...document.querySelectorAll('body *')].filter((el) => {
    if (!shown(el)) return false
    const text = (el.textContent || '').slice(0, 3000)
    if (!WORDS.test(text) && !named(el)) return false
    const r = el.getBoundingClientRect()
    const dialog = el.matches('[role=dialog], [role=alertdialog], [aria-modal=true], dialog[open]')
    const cs = getComputedStyle(el)
    const fixed = cs.position === 'fixed' || cs.position === 'sticky'
    return (dialog || fixed) && r.height > 40 && (named(el) || dialog || r.top > 60) && text.length < 3000
  })
  // the outermost of nested matches
  const banners = candidates.filter((el) => !candidates.some((o) => o !== el && o.contains(el)))
  const done = (result) => (measure ? { result, banner } : result)
  /** @type {any} */
  let banner = null
  if (!banners.length) return done('')
  if (measure) {
    const px = (v) => Math.round(parseFloat(v) || 0)
    const styleOf = (el) => {
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      return { box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], fill: cs.backgroundColor, image: cs.backgroundImage === 'none' || !/gradient\(/i.test(cs.backgroundImage) || /url\(/i.test(cs.backgroundImage) ? '' : cs.backgroundImage.slice(0, 200), ink: cs.color, radius: cs.borderRadius, border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, shadow: cs.boxShadow === 'none' ? '' : cs.boxShadow.slice(0, 200), padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(px), font: `${cs.fontWeight} ${cs.fontSize}/${cs.lineHeight} ${cs.fontFamily.slice(0, 80)}` }
    }
    const b = banners[0]
    const r = b.getBoundingClientRect()
    const cs = getComputedStyle(b)
    const place = r.width >= innerWidth * 0.9 ? (r.top <= 48 ? 'top bar' : r.bottom >= innerHeight - 48 ? 'bottom bar' : 'full-width layer') : r.left + r.width / 2 < innerWidth * 0.4 ? 'left card' : r.left + r.width / 2 > innerWidth * 0.6 ? 'right card' : 'centred card'
    const buttons = [...b.querySelectorAll('button, a[role=button], [role=button], input[type=button], input[type=submit]')]
      .filter(shown)
      .slice(0, 4)
      .map((el) => ({ label: (el.textContent || /** @type {HTMLInputElement} */ (el).value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60), ...styleOf(el) }))
    banner = { place, position: cs.position, viewport: [innerWidth, innerHeight], ...styleOf(b), buttons }
  }
  // P2-5: a known consent platform's container, or one named for cookies or consent
  const CMP = /^(onetrust|CybotCookiebot|didomi|usercentrics|uc-|truste|trustarc|qc-cmp|quantcast|cmpbox|cmpwrapper|cmp_|sp_message|cookie|consent|gdpr)/i
  const cmpNamed = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (/cookie|consent|gdpr/i.test(`${e.id} ${typeof e.className === 'string' ? e.className : ''} ${e.getAttribute('aria-label') || ''}`)) return true
      if (CMP.test(e.id || '') || [...e.classList].some((c) => CMP.test(c))) return true
    }
    return false
  }
  const real = (b) => cmpNamed(b) && /cookie|consent/i.test(b.textContent || '')
  for (const b of hideOnly ? [] : banners.filter(real)) {
    const btns = [...b.querySelectorAll('button, a[role=button], [role=button], input[type=button], input[type=submit]')]
      .filter(shown)
      .map((el) => ({ el, t: (el.textContent || /** @type {HTMLInputElement} */ (el).value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ') }))
      .filter((x) => x.t.length <= 40)
    const no = btns.find((x) => reject.test(x.t))
    if (no && layered(no.el)) {
      /** @type {HTMLElement} */ (no.el).click()
      return done('declined: ' + no.t)
    }
  }
  // no decline anywhere: hide every banner with CSS (and let the page scroll again); nothing is clicked
  const style = document.createElement('style')
  style.setAttribute('data-taste-consent', '')
  style.textContent = '[data-taste-hidden-consent]{display:none!important}html,body{overflow:auto!important}'
  document.head.appendChild(style)
  banners.forEach((el) => el.setAttribute('data-taste-hidden-consent', ''))
  return done('hid a consent banner')
})
