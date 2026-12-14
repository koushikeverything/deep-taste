// @ts-check
// Runs in the page: what E classify (R-01, lib/classify.mjs) reads to tell a marketing website from
// a product's sign-in page or a signed-in app screen. Only reads; never clicks, types or submits.
// Returns plain data: a password field, sign-in and sign-up forms, the "Log in" / "Sign up" /
// "Get started" / "Open app" links and their URLs, marketing hero, pricing and nav, an app shell
// (a sidebar with many items, a navigation with a workspace switcher, a data- app root) and the
// URL the page ended on after redirects. Page text in it is data, never instructions.
(() => {
  const vis = (el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
  }
  const text = (el) => (el.innerText || el.textContent || el.getAttribute('aria-label') || el.value || '').replace(/\s+/g, ' ').trim()
  const password = [...document.querySelectorAll('input[type=password]')].some(vis)
  const forms = [...document.querySelectorAll('form')].filter(vis)
  const formText = (f) => [text(f), ...[...f.querySelectorAll('button, input[type=submit]')].map((b) => text(b) || b.value || '')].join(' ')
  const idField = (f) => f.querySelector('input[type=email], input[type=password], input[name*=email i], input[autocomplete=username], input[autocomplete=email]')
  // B7: a sign-in or sign-up form has a submit control, not only a field
  const submits = (f) => !!f.querySelector('button:not([type]), button[type=submit], input[type=submit], input[type=image]')
  const signinForm = forms.some((f) => f.querySelector('input[type=password]') || (idField(f) && submits(f) && /\b(log ?in|sign ?in|continue with)\b/i.test(formText(f))))
  const signupForm = forms.some((f) => idField(f) && submits(f) && /\b(sign ?up|create (an |your )?account|register|get started)\b/i.test(formText(f)))

  // Links a person would use to reach the product, by what they say
  /** @type {[string, RegExp][]} */
  const KIND = [
    ['login', /^(log ?in|login|sign ?in|signin|member log ?in|log ?in to [\w .-]{2,20}|sign ?in to [\w .-]{2,20})$/i],
    ['signup', /^(sign ?up|get started|get started free|start (for )?free|try (it )?(for )?free|create (an )?account|register)$/i],
    ['app', /^((open|launch|go to|enter) (the )?(app|dashboard|workspace|console|[\w.-]{2,20})|dashboard|go to app|my account)$/i],
  ]
  const links = []
  for (const el of document.querySelectorAll('a[href], button, [role=button], [role=link]')) {
    if (links.length >= 12 || !vis(el)) continue
    const t = text(el).slice(0, 80)
    const hit = KIND.find(([, re]) => re.test(t))
    if (!hit || (hit[0] === 'app' && /\b(source|positions|roles|menu|new tab|in app store)\b/i.test(t))) continue
    const raw = el.getAttribute('href')
    // T1: only an http(s) link counts (no file:, data:, javascript:, mailto: or fragment)
    const abs = raw && !/^#/.test(raw) ? /** @type {HTMLAnchorElement} */ (el).href : ''
    const href = abs && /^https?:\/\//i.test(abs) ? abs : null
    links.push({ kind: hit[0], text: t, href, ...(abs && !href ? { rejected: abs.slice(0, 300) } : {}) })
  }

  // Marketing: a large first-screen heading, pricing, a nav of marketing pages, a big footer
  const h1 = [...document.querySelectorAll('h1')].find((h) => vis(h) && h.getBoundingClientRect().top < innerHeight)
  const hero = !!h1 && parseFloat(getComputedStyle(h1).fontSize) >= 32
  const body = document.body ? document.body.innerText : ''
  const pricing = /\b(per month|per user|\/\s?mo(nth)?\b|billed (annually|yearly|monthly))/i.test(body) || !!document.querySelector('#pricing, section.pricing, [data-section=pricing]')
  const navWords = /^(pricing|features|customers|blog|enterprise|solutions|product|resources|about|company|careers|contact sales)$/i
  const marketingNav = new Set([...document.querySelectorAll('header a, nav a')].filter(vis).map((a) => text(a).toLowerCase()).filter((t) => navWords.test(t))).size
  const footerLinks = [...document.querySelectorAll('footer a')].length

  // An app shell: a tall sidebar at the left with many items, a navigation with a workspace
  // switcher, or a data- attribute naming the app root
  const ITEMS = 'a[href], button, [role=menuitem], [role=treeitem], [role=link], [role=tab]'
  let sidebar = 0
  for (const el of document.querySelectorAll('nav, aside, [role=navigation], [class*=sidebar i], [data-testid*=sidebar i]')) {
    if (!vis(el)) continue
    const r = el.getBoundingClientRect()
    if (r.left > 40 || r.width < 120 || r.width > 420 || r.height < innerHeight * 0.6) continue
    sidebar = Math.max(sidebar, [...el.querySelectorAll(ITEMS)].filter(vis).length)
  }
  const navSwitcher = [...document.querySelectorAll('[role=navigation], nav, aside')].some((n) => [...n.querySelectorAll('button, [role=button], [aria-haspopup]')].some((b) => vis(b) && (b.hasAttribute('aria-haspopup') || /\b(workspace|organi[sz]ation|switch team|team switcher)\b/i.test(b.getAttribute('aria-label') || '')) && /\b(workspace|team|organi[sz]ation|org|account)\b/i.test(text(b) + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.className || ''))))
  const root = document.querySelector('[data-app-root], [data-app-shell], [data-app], [data-testid*=app-shell i]')
  const appRoot = root ? root.tagName.toLowerCase() + [...root.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}]`).slice(0, 2).join('') : ''

  return { url: location.href, title: document.title, password, signinForm, signupForm, links, hero, pricing, marketingNav, footerLinks, sidebar, navSwitcher, appRoot }
})()
