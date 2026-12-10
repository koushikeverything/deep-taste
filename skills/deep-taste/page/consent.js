// @ts-check
// Runs in the page, not in Node: a consent banner covers the page in every screenshot: decline it once if one is obvious.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(() => {
  // any language: reject first (the more private choice), else accept (either clears the banner), else hide it
  const accept = /^(accept|allow|agree|i agree|got it|ok|okay|accepter|tout accepter|j'accepte|autoriser|d'accord|akzeptieren|alle akzeptieren|zustimmen|einverstanden|aceptar|acepto|accetta|accetto|aceitar|accepteren|akkoord|godkänn|hyväksy)\b/i
  const reject = /^(reject|decline|deny|refuser|tout refuser|ablehnen|alle ablehnen|rechazar|rifiuta|rejeitar|weigeren)\b/i
  const btns = [...document.querySelectorAll('button, a[role=button], [role=button], input[type=button], input[type=submit]')]
    .filter((el) => el.getBoundingClientRect().width > 0)
    .map((el) => ({ el, t: (el.textContent || el.value || '').trim().replace(/\s+/g, ' ') }))
    .filter((b) => b.t.length <= 40)
  const b = btns.find((b) => reject.test(b.t)) || btns.find((b) => accept.test(b.t))
  if (b) { b.el.click(); return b.t }
  const banners = [...document.querySelectorAll('body *')].filter((el) => {
    const cs = getComputedStyle(el)
    return (cs.position === 'fixed' || cs.position === 'sticky') && /cookie|consent|gdpr|rgpd|privacy|datenschutz|confidentialit/i.test(el.textContent || '') && el.getBoundingClientRect().height > 40 && el.getBoundingClientRect().top > 60
  })
  banners.forEach((el) => el.style.setProperty('display', 'none', 'important'))
  return banners.length ? 'hid a consent banner' : ''
})()
