// @ts-check
// Runs in the page, not in Node: the probes explore.mjs uses to read and drive a screen.
//   loginState()            is this a sign-in wall or a bot check, and why
//   controls(all, only)     the numbered controls a person could use now (marks them data-taste-ref)
//   overlay(list)           numbered boxes over those controls for look.png (null removes them)
//   refInfo(n)              where control n is, scrolled into view
//   focusContext()          what has keyboard focus
//   styleOf(n)              the computed style of control n that states compare
//   sameSiteLinks()         every same-origin link on the page
// Plain JS, no Node APIs. Loaded by lib/page.mjs; called as (CONTROLS)("name", ...args) through
// probe() there, one expression per Runtime.evaluate.
(name, ...args) => {
  function loginState() {
    const vis = (el) => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
    }
    const pw = [...document.querySelectorAll('input[type=password]')].some(vis)
    const otp = [...document.querySelectorAll('input[autocomplete=one-time-code]')].some(vis)
    const path = /(^|\/)(log-?in|sign-?in|signin|sign_in|auth|sso|oauth2?|authorize|session\/new|u\/login)(\/|$)/i.test(location.pathname)
    const idp = /(accounts\.google\.com|login\.microsoftonline\.com|login\.live\.com|okta\.com|auth0\.com|appleid\.apple\.com|onelogin\.com|clerk\.accounts|workos\.com|\/login\/oauth)/i.test(location.href)
    const rejected = /accounts\.google\.com\/.*\/rejected|signin\/rejected/i.test(location.href)
    const signals = [rejected && 'Google refused this browser (it blocks automated windows): sign in with email, or use a browser tool this session has', pw && 'password field', otp && 'one-time code field', path && 'sign-in address', idp && 'identity provider'].filter(Boolean)
    // A bot or challenge wall (R-02 fallback), kept simple: an interstitial title, a known challenge
    // element, or a short page asking to prove you are human. Only detected, never answered.
    const ctitle = /^(just a moment|attention required|access denied|verify you are human|are you a robot|security check|checking your browser|one more step|pardon our interruption)\b/i.test(document.title.trim())
    const cel = !!document.querySelector('#challenge-form, #challenge-running, #cf-challenge-running, iframe[src*="challenges.cloudflare.com"], #px-captcha')
    const text = document.body ? document.body.innerText : ''
    const ctext = text.length < 3000 && /verify (that )?you are (a )?human|unusual traffic from your|enable javascript and cookies to continue|checking if the site connection is secure/i.test(text)
    const challenge = [ctitle && 'challenge page title', cel && 'challenge element', ctext && 'asks to prove you are human'].filter(Boolean)
    return { wall: signals.length > 0, signals, challenge, url: location.href, title: document.title }
  }

  // all: off-screen too. only: describe control n as numbered by the last look, renumbering nothing.
  function controls(all, only) {
    const sel = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=checkbox], [role=switch], [role=radio], [role=combobox], [role=treeitem], [role=slider], [contenteditable=""], [contenteditable=true], [tabindex]:not([tabindex="-1"])'
    const inView = (r) => r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
    const shown = (el) => {
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) return null
      const cs = getComputedStyle(el)
      if (cs.visibility === 'hidden' || +cs.opacity === 0) return null
      if (!all && !inView(r)) return null
      return r
    }
    // covered by a dialog or overlay: not something a person could click now
    const reachable = (el, r) => {
      const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1)
      const y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1)
      const h = document.elementFromPoint(x, y)
      return !h || el.contains(h) || h.contains(el)
    }
    const risky = /\b(delete|remove|destroy|erase|discard|trash|send|post|publish|share|invite|pay|buy|purchase|order|checkout|check out|subscribe|unsubscribe|upgrade|downgrade|cancel (plan|subscription|account)|deactivate|disable account|disconnect|revoke|transfer|archive|leave|sign out|log ?out|submit|confirm|approve|reject|merge|deploy|release|reset|restore|regenerate|rotate)\b/i
    const commit = /^(create|add|save|done|continue|next|finish|import|upload|apply|update|ok|yes)\b/i
    const secret = (el) => {
      if (!(/^(input|textarea)$/i.test(el.tagName) || el.isContentEditable)) return false
      const t = (el.getAttribute('type') || '').toLowerCase()
      const ac = (el.getAttribute('autocomplete') || '').toLowerCase()
      const hint = [el.name, el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.labels?.[0]?.innerText].join(' ')
      return t === 'password' || /password|cc-|one-time-code/.test(ac) || /pass(word|code|phrase)|card.?num|credit|cvc|cvv|ssn|social security|iban|routing|account.?num|\botp\b|token|secret|api.?key|\bpin\b/i.test(hint)
    }
    const labelOf = (el) => {
      const tag = el.tagName.toLowerCase()
      if ((tag === 'input' && !/^(button|submit|reset)$/i.test(el.type)) || tag === 'textarea' || tag === 'select')
        return el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || ''
      return el.getAttribute('aria-label') || el.innerText || el.value || el.title || el.querySelector('img[alt]')?.alt || el.querySelector('svg title')?.textContent || el.getAttribute('data-tooltip') || ''
    }
    const describe = (el, r, n) => {
      const tag = el.tagName.toLowerCase()
      const hint = el.getAttribute('data-testid') || el.getAttribute('aria-describedby') && document.getElementById(el.getAttribute('aria-describedby'))?.innerText || el.id || String(el.className && el.className.baseVal === undefined ? el.className : '').split(' ')[0]
      const label = labelOf(el).replace(/\s+/g, ' ').trim() || (el.querySelector('svg') ? `(icon${hint ? ': ' + String(hint).slice(0, 30) : ''})` : '')
      const st = []
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') st.push('disabled')
      if (el.getAttribute('aria-selected') === 'true' || (el.getAttribute('aria-current') && el.getAttribute('aria-current') !== 'false')) st.push('selected')
      if (el.getAttribute('aria-expanded') === 'true') st.push('expanded')
      if (el.checked || el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true') st.push('on')
      const inFlow = !!el.closest('form, dialog, [role=dialog], [role=alertdialog]')
      return {
        n,
        kind: el.getAttribute('role') || (tag === 'input' ? 'input:' + (el.type || 'text') : tag === 'a' ? 'link' : tag),
        label: label.slice(0, 70),
        href: tag === 'a' ? (el.getAttribute('href') || '').slice(0, 90) : undefined,
        box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        writes: risky.test(label) || (el.type === 'submit' && !el.closest('[role=search]')) || (inFlow && commit.test(label)),
        secret: secret(el),
        state: st,
      }
    }
    if (only != null) {
      const el = document.querySelector(`[data-taste-ref="${only}"]`)
      return el ? describe(el, el.getBoundingClientRect(), +only) : null
    }
    for (const e of document.querySelectorAll('[data-taste-ref]')) e.removeAttribute('data-taste-ref')
    const list = []
    const chosen = []
    for (const el of document.querySelectorAll(sel)) {
      if (list.length >= 180) break
      const r = shown(el)
      if (!r || (!all && !reachable(el, r))) continue
      if (chosen.some((p) => p.contains(el) && p !== el && p.matches('a[href], button, [role=button], [role=link], [role=tab], [role=menuitem], [role=option]'))) continue
      // a focusable wrapper (scroll region, panel) is not a control when it holds controls
      const native = el.matches('a[href], button, input, select, textarea, summary, [role]')
      if (!native && (el.querySelector(sel) || r.width * r.height > innerWidth * innerHeight * 0.25)) continue
      chosen.push(el)
      const n = list.length + 1
      el.setAttribute('data-taste-ref', String(n))
      list.push(describe(el, r, n))
    }
    const open = [...document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true], [role=menu], [role=listbox], [role=tooltip], [popover]:popover-open')]
      .filter((e) => shown(e))
      .map((e) => e.getAttribute('role') || e.tagName.toLowerCase())
    const heads = [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('h1, h2, h3, [role=heading]'))]
      .filter((e) => shown(e))
      .map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 8)
    const scroller = document.scrollingElement || document.documentElement
    return { list, open: [...new Set(open)], heads, url: location.href, title: document.title, dpr: devicePixelRatio, vw: innerWidth, vh: innerHeight, scroll: [Math.round(scroller.scrollTop), scroller.scrollHeight] }
  }

  // Numbered boxes over the controls for look.png; built with DOM calls (Trusted Types forbid innerHTML)
  function overlay(list) {
    document.getElementById('__taste_overlay')?.remove()
    if (!list) return
    const host = document.createElement('div')
    host.id = '__taste_overlay'
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647'
    const root = host.attachShadow({ mode: 'open' })
    for (const c of list) {
      const [x, y, w, h] = c.box
      if (y > innerHeight || y + h < 0) continue
      const tone = c.writes || c.secret ? '#ff7a00' : '#ff00aa'
      const b = document.createElement('div')
      b.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;outline:1.5px solid ${tone};border-radius:2px`
      const i = document.createElement('div')
      i.textContent = String(c.n)
      i.style.cssText = `position:absolute;left:-1px;${y < 14 ? 'top:0' : 'top:-14px'};font:600 10px/13px ui-monospace,Menlo,monospace;color:#fff;background:${tone};padding:0 3px;border-radius:2px`
      b.appendChild(i)
      root.appendChild(b)
    }
    document.documentElement.appendChild(host)
  }

  function refInfo(n) {
    const el = /** @type {HTMLInputElement | null} */ (document.querySelector(`[data-taste-ref="${n}"]`))
    if (!el) return null
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const r = el.getBoundingClientRect()
    const form = el.closest('form')
    const search = !!(el.closest('[role=search]') || el.type === 'search' || /search|query|\bq\b|find|filter/i.test([el.name, el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label')].join(' ')))
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, box: { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }, inForm: !!form, search, editable: el.isContentEditable || /^(input|textarea)$/i.test(el.tagName) }
  }

  function focusContext() {
    const el = /** @type {HTMLInputElement | null} */ (document.activeElement)
    if (!el || el === document.body) return { editable: false, inForm: false, search: false, label: '' }
    const label = (el.getAttribute('aria-label') || el.innerText || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 60)
    const search = !!(el.closest('[role=search]') || el.type === 'search' || /search|query|\bq\b|find|filter/i.test([el.name, el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label')].join(' ')))
    return { editable: el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName), inForm: !!el.closest('form'), search, label, tag: el.tagName.toLowerCase(), type: el.type || '' }
  }

  function styleOf(n) {
    const el = document.querySelector(`[data-taste-ref="${n}"]`)
    if (!el) return null
    const cs = getComputedStyle(el)
    const keys = ['color', 'backgroundColor', 'backgroundImage', 'borderColor', 'borderWidth', 'borderRadius', 'boxShadow', 'outline', 'outlineOffset', 'opacity', 'transform', 'textDecorationLine', 'filter', 'fontWeight', 'transition']
    return Object.fromEntries(keys.map((k) => [k, cs[k]]))
  }

  function sameSiteLinks() {
    const out = new Set()
    for (const a of document.querySelectorAll('a[href]')) {
      try {
        const u = new URL(a.getAttribute('href'), location.href)
        if (u.origin !== location.origin) continue
        out.add(u.pathname + u.search)
      } catch {}
    }
    return [...out]
  }

  const probes = { loginState, controls, overlay, refInfo, focusContext, styleOf, sameSiteLinks }
  return probes[name](...args)
}
