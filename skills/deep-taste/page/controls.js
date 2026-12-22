// @ts-check
// Runs in the page, not in Node: the probes explore.mjs uses to read and drive a screen.
//   loginState()            is this a sign-in wall or a bot check, and why
//   controls(all, only, ref) the numbered controls a person could use now (marks them data-taste-ref);
//                           with only (and ref, the { sel, label } look saved), control n, found again
//                           by its selector or label when the page re-rendered it
//   overlay(list)           numbered boxes over those controls for look.png (null removes them)
//   refInfo(n)              where control n is, scrolled into view
//   focusContext()          what has keyboard focus, and whether pressing Enter on it writes (as a click)
//   styleOf(n)              the computed style of control n that states compare
//   sameSiteLinks()         every same-origin link on the page
//   challengeState()        a bot challenge or access-denied page: its signals (loop 4 F-01, W2)
//   siteLinks()             same-host links in the header, nav and footer (loop 4 F-02)
// Plain JS, no Node APIs. Loaded by lib/page.mjs; called as (CONTROLS)("name", ...args) through
// probe() there, one expression per Runtime.evaluate.
(name, ...args) => {
  // Loop 4 W3: true only in the copy of this script lib/page.mjs hands to a website run (session.json
  // `site`). It is baked into the source Node evaluates, so nothing the page sets can turn it on.
  const SITE = /*SITE*/ false
  // The ⚠ guard (D10, S14), shared by controls() and focusContext() so a click and a key on the same
  // control are judged alike (R-11):
  // - strong write verbs are flagged always, whatever the popup attributes;
  // - a control that only opens a menu, popup or tab (aria-haspopup, aria-expanded, role=tab), or whose
  //   label is a pure view action (search, more, menu, open or close the sidebar, filter, sort, view,
  //   tab), is view-only: not flagged unless its label has a strong write verb;
  // - otherwise the loop-1 rules stand, except that a submit counts only inside a form (el.form): a
  //   <button> with no type reports type "submit" even outside any form.
  const risky = /\b(delete|remove|destroy|erase|discard|trash|send|post|publish|share|invite|pay|buy|purchase|order|checkout|check out|subscribe|unsubscribe|upgrade|downgrade|cancel (plan|subscription|account)|deactivate|disable account|disconnect|revoke|transfer|archive|leave|sign out|log ?out|submit|confirm|approve|reject|merge|deploy|release|reset|restore|regenerate|rotate)\b/i
  // S8 / S14: approve, reject, confirm, reset, restore, rotate, regenerate, unsubscribe, disconnect,
  // deactivate and cancel plan|subscription are strong too: no popup attribute ever unflags them
  const strong = /\b(delete|remove|destroy|send|post|publish|invite|pay|buy|purchase|checkout|check out|subscribe|unsubscribe|archive|submit|transfer|deploy|merge|revoke|leave|sign out|log ?out|approve|reject|confirm|reset|restore|rotate|regenerate|disconnect|deactivate|cancel (plan|subscription))\b/i
  const commit = /^(create|add|save|done|continue|next|finish|import|upload|apply|update|ok|yes)\b/i
  const view = /^(search|more|menu|filters?|sort|views?|tabs?)\b|^(open|close|toggle|collapse|expand|show|hide) (the )?(side ?bar|menu|panel|nav|navigation)\b/i
  // T2: one-click writes, flagged everywhere (not only in forms or dialogs), popup or not: a "New" or
  // "Add" that opens a create menu is ⚠ too (the user can approve opening it with --ok)
  const oneClick = /^(new|create|add|duplicate|copy to|move to)\b|\b(star|unstar|pin|unpin|follow|unfollow|like|unlike|watch|unwatch|mark as|assign|archive|favou?rite|unfavou?rite)\b/i
  // T2: a switch, checkbox, radio or select changes a setting, unless it only filters or sorts the view
  const VIEW_SCOPE = /\b(filters?|sort|view options?)\b/i
  const nameOf = (e) => e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (id && document.getElementById(id)?.textContent) || '').join(' ')
  const inViewScope = (el) => {
    if (el.closest('[role=search]')) return true
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      if (VIEW_SCOPE.test(nameOf(e) || e.querySelector(':scope > legend')?.textContent || '')) return true
      if (e.matches('[role=menu], [role=listbox], [role=dialog], dialog, [popover]') && e.id) {
        const opener = document.querySelector(`[aria-controls="${CSS.escape(e.id)}"]`)
        if (opener && VIEW_SCOPE.test(nameOf(opener) || opener.textContent || '')) return true
      }
    }
    return false
  }
  // P2-4: an option of a listbox (a custom select), a pressed/unpressed button, a slider and a range
  // input change a value too
  const isToggle = (el) => {
    const role = el.getAttribute('role') || ''
    // pass 4 P3: aria-checked with no role is a toggle too
    return /^(switch|checkbox|radio|menuitemcheckbox|menuitemradio|slider)$/.test(role) || (el.hasAttribute('aria-checked') && !role) || (role === 'option' && !!el.closest('[role=listbox]')) || (el.hasAttribute('aria-pressed') && el.getAttribute('aria-pressed') !== 'undefined') || (el.tagName === 'INPUT' && /^(checkbox|radio|range)$/i.test(el.type)) || el.tagName === 'SELECT'
  }
  // P2-4: the anchored tests read the label without leading symbols ("+ New", "＋ Add") or the
  // "(icon: " prefix look gives an unnamed icon ("(icon: create-task)")
  const bare = (label) => String(label).replace(/^\(icon:?\s*/i, '').replace(/^[^\p{L}]+/u, '')
  const writesOf = (el, label) => {
    const b = bare(label)
    if (strong.test(label) || oneClick.test(b)) return true
    if (isToggle(el) && !inViewScope(el)) return true
    const popup = (el.hasAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false') || el.hasAttribute('aria-expanded') || el.getAttribute('role') === 'tab'
    if (popup || view.test(b)) return false
    const inFlow = !!el.closest('form, dialog, [role=dialog], [role=alertdialog]')
    return risky.test(label) || (el.type === 'submit' && !!el.form && !el.closest('[role=search]')) || (inFlow && commit.test(b))
  }
  // 🔒 (S1, S9): password, payment, one-time-code and secret fields; the user types them. A superset of
  // page/fields.js's sensitive tokens for credentials: code, verif, mfa, 2fa, otp, auth, card, pass,
  // read from every attribute, the labels and aria-labelledby, as fields.js reads them.
  const CREDENTIAL = /pass(word|code|phrase)?|pwd|card|credit|\bcc\b|cvc|cvv|csc|code|verif|mfa|2fa|otp|one.?time|auth|ssn|social security|iban|routing|account.?num|token|secret|api.?key|\bpin\b/i
  const secret = (el) => {
    if (!el || !(/^(input|textarea)$/i.test(el.tagName) || el.isContentEditable)) return false
    const t = (el.getAttribute('type') || '').toLowerCase()
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase()
    const root = el.getRootNode() // P2-1: a field in a shadow root or a frame names its labels there
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (id && root.getElementById?.(id)?.textContent) || '').join(' ')
    const hint = [...el.attributes].map((a) => `${a.name}=${a.value}`).concat([...(el.labels || [])].map((l) => l.innerText || l.textContent || ''), by).join(' ')
    return t === 'password' || /password|cc-|one-time-code/.test(ac) || CREDENTIAL.test(hint)
  }
  // S17 (P1-1, pass 4 P1-4): a search box is known by structure only, never by its text: an input inside
  // [role=search], an input type=search, or role=searchbox. A combobox is a picker (Enter commits an
  // option), and a textarea or contenteditable is never search (a composer that says "Search or ask…").
  const isSearch = (el) => {
    if (!el || el.isContentEditable || el.tagName === 'TEXTAREA') return false
    const role = el.getAttribute('role') || ''
    if (role === 'combobox') return false
    return !!((el.tagName === 'INPUT' && (el.closest('[role=search]') || el.type === 'search') && !/^(checkbox|radio|range|button|submit|reset|image|file|color|hidden)$/i.test(el.type)) || role === 'searchbox')
  }
  // 1.2.1 U5: a combobox that searches (a command palette, a header search) takes typed text without a
  // code, never Enter or Tab (either may pick its active option). Known by structure: an <input
  // role=combobox> inside [role=search], or inside a dialog or popover whose name starts with search,
  // command palette or jump to.
  // A combobox's own name or placeholder is never enough (check pass 1.2.1, P1-2: a "Search statuses"
  // picker). Any other combobox is a picker (assignee, labels): no typing.
  const SEARCHY = /^(search|command palette|commands|jump to|search or jump to)\s*(…|\.\.\.)?$/i // the whole name (pass 3 P3-2: not "Search settings")
  const searchCombo = (el) => {
    if (!el || el.tagName !== 'INPUT' || el.getAttribute('role') !== 'combobox' || el.isContentEditable) return false
    if (/^(checkbox|radio|range|button|submit|reset|image|file|color|hidden|password)$/i.test(el.type)) return false
    if (el.closest('[role=search]')) return true
    const layer = el.closest('dialog, [role=dialog], [popover]')
    const layerName = layer ? (layer.getAttribute('aria-label') || '') + ' ' + (layer.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (id && document.getElementById(id)?.textContent) || '').join(' ') : ''
    return SEARCHY.test(one(layerName))
  }
  /** One line: every run of whitespace (newlines included) becomes one space (S3). */
  const one = (s) => String(s || '').replace(/\s+/g, ' ').trim()
  // visually hidden (sr-only): a 1×1 box, a clip of nothing, or clip-path inset(50%+)
  const srOnly = (e) => {
    const r = e.getBoundingClientRect()
    const cs = getComputedStyle(e)
    return r.width <= 1 || r.height <= 1 || /inset\(\s*(50|[5-9]\d|100)%/.test(cs.clipPath) || /^rect\(\s*0(px)?[\s,]+0(px)?[\s,]+0(px)?[\s,]+0(px)?\s*\)$/.test(cs.clip)
  }
  // B2: an element's text split into what is seen and what only a screen reader reads
  const texts = (el) => {
    let seen = '', sr = ''
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (!t.nodeValue || !t.nodeValue.trim()) continue
      let hidden = false, gone = false
      for (let p = t.parentElement; p && p !== el.parentElement; p = p.parentElement) {
        const cs = getComputedStyle(p)
        if (cs.display === 'none' || cs.visibility === 'hidden' || p.closest('svg, [aria-hidden=true]')) { gone = true; break }
        if (srOnly(p)) hidden = true
      }
      if (gone) continue
      if (hidden) sr += ' ' + t.nodeValue
      else seen += ' ' + t.nodeValue
    }
    return { seen: seen.trim(), sr: sr.trim() }
  }
  // B2: aria-label, aria-labelledby, the seen text (or a button input's value, an img alt, an svg
  // title), title, sr-only text, then data-tooltip / data-content / data-tip; class or testid last
  // (the "(icon: …)" hint in describe)
  const labelOf = (el) => {
    const tag = el.tagName.toLowerCase()
    if ((tag === 'input' && !/^(button|submit|reset)$/i.test(el.type)) || tag === 'textarea' || tag === 'select')
      return el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || ''
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (id && document.getElementById(id)?.textContent) || '').join(' ').trim()
    const t = texts(el)
    return el.getAttribute('aria-label') || by || t.seen || (tag === 'input' ? el.value : '') || el.querySelector('img[alt]')?.alt || el.querySelector('svg title')?.textContent || el.title || t.sr || el.getAttribute('data-tooltip') || el.getAttribute('data-content') || el.getAttribute('data-tip') || tipOf(el)
  }
  // U9 GitHub #8: a tooltip element that names the control: <tool-tip for=id> (GitHub), or the
  // tooltip a [popovertarget] opens (only a tooltip: a menu's text is not a name)
  const tipOf = (el) => {
    const tip = (el.id && document.querySelector(`tool-tip[for="${CSS.escape(el.id)}"], [role=tooltip][for="${CSS.escape(el.id)}"]`)) || (el.getAttribute('popovertarget') && document.getElementById(el.getAttribute('popovertarget')))
    return tip && (tip.tagName === 'TOOL-TIP' || tip.getAttribute('role') === 'tooltip') ? one(tip.textContent) : ''
  }
  // U9 GitHub #8: a generated id or class says nothing to a person: a React id (_R_…, :r…:), an
  // emotion or styled-components class (css-…, sc-…), or a CSS-module hash suffix (-9n-Xk, ___3xQ1a)
  const hashed = (s) => {
    if (/^(_R_|:r|:R|css-|sc-)/.test(s)) return true
    const tail = (s.match(/[-_]((?:[A-Za-z0-9]{1,3}[-_])?[A-Za-z0-9]{1,6})$/) || ['', ''])[1].replace(/[-_]/g, '')
    return tail.length >= 4 && /\d|[a-z][A-Z]|[A-Z][a-z]*[A-Z]/.test(tail)
  }
  // the label look prints: the name, else "(icon: <testid, id or class>)" for an unnamed icon control
  const shownLabel = (el) => {
    const name = one(labelOf(el))
    if (name) return name.slice(0, 70)
    if (!el.querySelector('svg, img, i, [class*=icon]')) return ''
    const classes = String(el.className && el.className.baseVal === undefined ? el.className : '').split(/\s+/)
    const hint = [el.getAttribute('data-testid'), el.getAttribute('aria-describedby') && document.getElementById(el.getAttribute('aria-describedby'))?.innerText, el.id, ...classes].find((h) => h && !hashed(one(h))) || ''
    return `(icon${hint ? ': ' + one(hint).slice(0, 30) : ''})`.slice(0, 70)
  }
  // a selector that finds the control again after a re-render (id when unique, else an nth-of-type path)
  const selOf = (el) => {
    const parts = []
    for (let e = el; e && e.nodeType === 1 && e !== document.documentElement; e = e.parentElement) {
      if (e.id && /^[A-Za-z][\w-]*$/.test(e.id) && document.querySelectorAll('#' + CSS.escape(e.id)).length === 1) { parts.unshift('#' + CSS.escape(e.id)); break }
      let i = 1
      for (let x = e.previousElementSibling; x; x = x.previousElementSibling) if (x.tagName === e.tagName) i++
      parts.unshift(e.tagName.toLowerCase() + ':nth-of-type(' + i + ')')
    }
    return parts.join(' > ')
  }
  // the shortcuts a control advertises: aria-keyshortcuts, or "⌘K" / "Ctrl+K" in its label or title,
  // as "Alt+Control+Meta+Shift+K" (modifiers in that order)
  const MOD = { '⌘': 'Meta', cmd: 'Meta', command: 'Meta', meta: 'Meta', '⌃': 'Control', ctrl: 'Control', control: 'Control', '⌥': 'Alt', alt: 'Alt', option: 'Alt', opt: 'Alt', '⇧': 'Shift', shift: 'Shift' }
  const KEY = { '↵': 'Enter', '⏎': 'Enter', return: 'Enter', enter: 'Enter', '⌫': 'Backspace', backspace: 'Backspace', del: 'Delete', delete: 'Delete', esc: 'Escape', escape: 'Escape', space: 'Space' }
  const canon = (mods, key) => {
    const k = KEY[key.toLowerCase()] || (key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1))
    return [...new Set(mods.map((m) => MOD[m.toLowerCase()] || m))].sort().concat(k).join('+')
  }
  const keysOf = (el, label) => {
    const out = new Set()
    for (const alt of (el.getAttribute('aria-keyshortcuts') || '').split(/\s+/).filter(Boolean)) { const p = alt.split('+'); out.add(canon(p.slice(0, -1), p[p.length - 1])) }
    const text = [label, el.getAttribute('title') || '', el.getAttribute('aria-label') || ''].join(' ')
    for (const m of text.matchAll(/((?:[⌘⌃⌥⇧]\s*)+)([A-Za-z0-9↵⏎⌫\/.,])/g)) out.add(canon([...m[1].replace(/\s/g, '')], m[2]))
    for (const m of text.matchAll(/\b((?:(?:ctrl|cmd|command|alt|option|shift|meta)\s*\+\s*)+)([A-Za-z0-9]|enter|esc|delete|backspace)\b/gi)) out.add(canon(m[1].split('+').map((x) => x.trim()).filter(Boolean), m[2]))
    return [...out]
  }

  // S17: the allow-list. Without an approval code (S18) a click may press only a view-only control:
  // - a link (<a href>, http(s), same origin, no download attribute; lib/walk.mjs also runs goCheck);
  // - a role=tab, or a <summary>;
  // - a button that opens something (aria-expanded, or aria-haspopup not false) whose label has no
  //   write verb (S14's verbs only narrow what counts as view-only);
  // - a close or cancel control inside an open dialog.
  // Everything else needs a code. Returns '' when view-only, else why not.
  // U15b P3-5: the one shared verb list (lib/verbs.mjs, inlined by lib/page.mjs), with -ed, -ion, -al
  const WRITE_WORD = new RegExp('\\b(?:' + /*WRITE_SOURCE*/ 'delete' + ')\\b', 'i')
  const writeWord = (label) => strong.test(label) || oneClick.test(bare(label)) || WRITE_WORD.test(bare(label))
  // check pass (security P1-1, P1-2, P2-1): the structural rules refuse any write verb in its base form, a
  // one-click word or a commit word; only past participles ("Files changed") name a state and may pass
  const WRITE_BASE = new RegExp('\\b(?:' + /*WRITE_BASE*/ 'delete' + ')\\b', 'i')
  const baseWrite = (label) => strong.test(label) || oneClick.test(bare(label)) || commit.test(bare(label)) || WRITE_BASE.test(bare(label))
  // check pass (P3-4): a custom element or a shadow root in a container hides its controls from querySelector
  const opaque = (c) => [...c.querySelectorAll('*')].some((e) => e.shadowRoot || e.tagName.includes('-'))
  const dialogOf = (el) => {
    const d = el.closest('dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true]')
    if (!d) return null
    const r = d.getBoundingClientRect()
    return r.width > 1 && r.height > 1 && getComputedStyle(d).visibility !== 'hidden' ? d : null
  }
  // U15b P1-2: attributes that make a link do more than open a page
  const SCRIPTED = /^(data-method|data-turbo-method|data-remote|data-confirm|data-turbo-confirm|hx-(post|put|patch|delete)|on(click|mousedown|mouseup|pointerdown|pointerup|auxclick)|ng-click|v-on:click|@click|x-on:click|data-action)$/i
  // U15b P2-3: a dialog's own words: its text outside its buttons, links and fields
  const dialogText = (d) => {
    const out = []
    const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT)
    for (let t = w.nextNode(); t && out.join(' ').length < 600; t = w.nextNode()) if (!t.parentElement?.closest('button, a, [role=button], input, select, textarea, label')) out.push(t.textContent || '')
    return one(out.join(' '))
  }
  // Loop 3 U8 (R-04, P6): three structural rules, tried before 1.2.1's. Each only adds passes: true when
  // the structure proves the control view-only, else false, and 1.2.1's verdict stands unchanged (F-05:
  // undecidable never passes). A label is never read to pass, only to refuse (a strong verb anywhere,
  // 1.2.1 P2-2). aria-expanded=true alone is never evidence (pass 2 P1-A).
  const openLayer = (e) => {
    if (!e || e.closest('[hidden], [inert]')) return false
    if (e.hasAttribute('popover') && !e.matches(':popover-open')) return false
    if (e.tagName === 'DIALOG' && !e.open) return false
    const r = e.getBoundingClientRect()
    const cs = getComputedStyle(e)
    return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none'
  }
  const isLinkEl = (e) => e.tagName === 'A' && e.hasAttribute('href')
  // the link rule without the label check: same origin, http(s), no download, no SCRIPTED attribute, not
  // checked or pressed, and (stricter than a plain link) another document: a fragment of this page only
  // triggers a script, so it is no evidence of a view
  const structuralLink = (el, label, base) => {
    if (el.hasAttribute('download') || el.hasAttribute('aria-checked') || el.hasAttribute('aria-pressed')) return false
    let u
    try { u = new URL(el.getAttribute('href'), base) } catch { return false }
    if (!/^https?:$/.test(u.protocol) || u.origin !== new URL(base).origin) return false
    if ([...el.attributes].some((a) => SCRIPTED.test(a.name))) return false
    if (u.href.replace(/#.*$/, '') === base.replace(/#.*$/, '')) return false
    return !baseWrite(label)
  }
  // structuralTab: an <a href role=tab> whose tablist holds only <a href> tabs
  const structuralTab = (el, label, base) => {
    if (!isLinkEl(el) || el.getAttribute('role') !== 'tab') return false
    const list = el.parentElement?.closest('[role=tablist]')
    if (!list || !openLayer(list)) return false
    const tabs = [...list.querySelectorAll('[role=tab]')]
    return tabs.includes(el) && tabs.every(isLinkEl) && !opaque(list) && structuralLink(el, label, base)
  }
  // structuralNav (SPEC R-04 "a nav"): a plain <a href> in a shown <nav> / role=navigation whose controls are
  // all <a href> (a button, field or toggle in it breaks the evidence), outside any dialog or menu layer, in a
  // nav not about a write by its name; the label only refuses (a strong verb, or a one-click word: "Star",
  // "New issue")
  const NAV_OTHER = 'button, input, select, textarea, summary, [role=button], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=checkbox], [role=switch], [role=radio], [role=combobox], [role=slider], [role=tab], [contenteditable]:not([contenteditable=false])'
  const structuralNav = (el, label, base) => {
    if (!isLinkEl(el) || (el.getAttribute('role') || 'link') !== 'link') return false
    const nav = el.parentElement?.closest('nav, [role=navigation]')
    if (!nav || !openLayer(nav) || nav.closest('dialog, [role=dialog], [role=alertdialog], [aria-modal=true], [role=menu], [role=listbox], [popover]')) return false
    // 1.3.0 A-10 (live GitHub "Files changed"): a nav may hold ONE overflow opener ("More items": a button
    // with aria-haspopup true|menu and aria-expanded, in no form (a typeless button reports "submit" anywhere), label with no write word); any other
    // control, or a second opener, breaks the evidence
    const others = [...nav.querySelectorAll(NAV_OTHER)]
    const overflow = (b) => b.tagName === 'BUTTON' && !b.getAttribute('role') && /^(true|menu)$/.test(b.getAttribute('aria-haspopup') || '') && b.hasAttribute('aria-expanded') && !b.form && !baseWrite(shownLabel(b) || b.textContent || '') && !writeWord(shownLabel(b) || b.textContent || '')
    if (others.length > 1 || (others.length === 1 && !overflow(others[0])) || opaque(nav)) return false
    // A-10 fix review (P2): a layer between the link and its nav (the overflow's panel, a menu, a popover
    // rendered inside the nav) is no evidence either; nor a link inside what the overflow opener targets
    for (let a = el.parentElement; a && a !== nav; a = a.parentElement) if (a.matches('dialog, [role=dialog], [role=alertdialog], [aria-modal=true], [role=menu], [role=listbox], [popover]')) return false
    if (others.length === 1) for (const at of ['aria-controls', 'popovertarget', 'commandfor']) for (const id of (others[0].getAttribute(at) || '').split(/\s+/)) if (id && document.getElementById(id)?.contains(el)) return false
    // check pass (P2-1): a nav inside a panel that an opener shows (an account dropdown) is a layer;
    // walked from the link, so a panel inside the nav counts too
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (a.id && document.querySelector(`[aria-controls~="${CSS.escape(a.id)}"], [aria-owns~="${CSS.escape(a.id)}"]`)) return false
    const name = (nav.getAttribute('aria-label') || '') + ' ' + (nav.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (id && document.getElementById(id)?.textContent) || '').join(' ')
    if (writeWord(one(name))) return false
    return structuralLink(el, label, base)
  }
  // linkMenu: an <a href role=menuitem> in an open role=menu whose items are all <a href role=menuitem>
  // (any other control in it, a pin or a checkbox, breaks the evidence), in a menu that is not about a
  // write by its own name or its opener's (1.2.1 P2-1)
  const MENU_ITEM = '[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=button], [role=switch], [role=checkbox], [role=radio], button, input, select, textarea, [contenteditable]:not([contenteditable=false])'
  const linkMenu = (el, label, base) => {
    if (!isLinkEl(el) || el.getAttribute('role') !== 'menuitem') return false
    const menu = el.parentElement?.closest('[role=menu]')
    if (!menu || !openLayer(menu)) return false
    const items = [...menu.querySelectorAll(MENU_ITEM)]
    if (!items.includes(el) || !items.every((i) => isLinkEl(i) && i.getAttribute('role') === 'menuitem') || opaque(menu)) return false
    const opener = menu.id ? document.querySelector(`[aria-controls~="${CSS.escape(menu.id)}"]`) : null
    const name = (menu.getAttribute('aria-label') || '') + ' ' + (menu.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (id && document.getElementById(id)?.textContent) || '').join(' ') + ' ' + (opener ? shownLabel(opener) : '')
    return !writeWord(one(name)) && structuralLink(el, label, base)
  }
  // a field in the layer that holds what the user typed or chose; a contenteditable with text counts
  // (its text may be a draft, and that cannot be told apart)
  const filled = (d) => {
    for (const f of d.querySelectorAll('input, textarea, select, [contenteditable]:not([contenteditable=false])')) {
      if (f.tagName === 'SELECT') { if ([...f.options].some((o) => o.selected !== o.defaultSelected)) return true }
      else if (f.tagName === 'INPUT' && /^(checkbox|radio)$/i.test(f.type)) { if (f.checked !== f.defaultChecked) return true }
      else if (f.tagName === 'INPUT' && /^(hidden|submit|button|reset|image)$/i.test(f.type)) continue
      else if (/^(INPUT|TEXTAREA)$/.test(f.tagName)) { if (f.value !== f.defaultValue) return true }
      else if (one(f.textContent)) return true
    }
    return false
  }
  // structuralClose: a button inside an open layer d that names d, by id, as what it closes
  const LAYER = 'dialog, [role=dialog], [role=alertdialog], [aria-modal=true], [role=menu], [popover]'
  const structuralClose = (el, label) => {
    const role = el.getAttribute('role') || ''
    if (!((el.tagName === 'BUTTON' && !role) || role === 'button')) return false
    const d = el.parentElement?.closest(LAYER)
    if (!d || !d.id || !openLayer(d)) return false
    const id = d.id
    // check pass (P1-2): aria-controls means "controls", not "closes": it and data-close-dialog-id count only
    // with a close word as the label; commandfor+close and popovertargetaction=hide are browser-defined closes
    const closeLabel = /^(close|cancel|dismiss|hide|collapse|shut|exit)\b/i.test(bare(label))
    const refs = (closeLabel && (el.getAttribute('aria-controls') || '').split(/\s+/).includes(id))
      || (closeLabel && el.getAttribute('data-close-dialog-id') === id)
      || (el.getAttribute('commandfor') === id && /^(close|request-close|hide-popover)$/.test(el.getAttribute('command') || ''))
      || (el.getAttribute('popovertarget') === id && el.getAttribute('popovertargetaction') === 'hide')
    if (!refs) return false
    if (el.form && (el.tagName !== 'BUTTON' || /^(submit|image)$/i.test(el.type))) return false // a submit control of a form
    // its label may only refuse: past its close word, any write word ("Save", "Close and delete") does
    if (strong.test(label) || commit.test(bare(label)) || writeWord(bare(label).replace(/\b(close|cancel|dismiss|hide|collapse|shut|exit)\b/gi, ' ')) || filled(d)) return false
    const name = (d.getAttribute('aria-label') || '') + ' ' + (d.getAttribute('aria-labelledby') || '').split(/\s+/).map((x) => (x && document.getElementById(x)?.textContent) || '').join(' ')
    return !writeWord(one(name)) && !writeWord(dialogText(d)) // U15b P2-3: not a dialog about a write
  }
  // Loop 4 W3 (R-09), periodToggle: in a website run only (SITE), one control of a two-option group whose two
  // option labels are both billing periods ("Monthly" / "Yearly", "Billed annually"…, with at most a "save 20%"
  // badge): the pricing toggle, which only changes the prices shown. The group is:
  // - role=radio in a role=radiogroup, or role=tab in a role=tablist, holding exactly those two options;
  // - two buttons with aria-pressed, the only controls of their parent;
  // - two <input type=radio> of one name, the only controls of their nearest common container;
  // - one role=switch whose container holds no other control and exactly two texts beside it.
  // Never a link, nor inside a form that has a submit control, nor with a framework write attribute. Like
  // U8's rules it only adds a pass: false leaves the verdict below unchanged (deny by default).
  // Check round 1 (W3), stricter:
  // - no option in a form at all (o.form, or a <form> ancestor of an option or of the group: a form's onchange,
  //   phx-change or wire:submit can send it without a submit control);
  // - no framework or script binding on an option or any ancestor up to <body> (PERIOD_BIND, SCRIPTED);
  // - every text source of each option (aria-label, aria-labelledby's text, the shown text, title, an input's
  //   <label>s) is empty or a billing period: aria-label "Yearly" on "Switch to yearly and charge now" fails;
  // - the group's own text, less the texts that are billing periods, has no write word.
  const PERIOD = /^(?:billed |pay |paid )?(?:monthly|yearly|annually|annual|quarterly|weekly|month|year|per month|per year)(?: billing| plan| pricing)?(?:\s*[(\-–·]?\s*(?:save|get)?\s*(?:up to )?\d{1,2}\s?%(?:\s*off)?\s*\)?)?$/i
  const PERIOD_WRITE_ATTR = /^(data-method|data-turbo-method|data-remote|hx-(post|put|patch|delete)|formaction|form)$/i
  const PERIOD_CONTROLS = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=checkbox], [role=switch], [role=radio], [role=combobox], [role=slider], [contenteditable]:not([contenteditable=false])'
  const SUBMIT = 'button:not([type=button]):not([type=reset]), input[type=submit], input[type=image]'
  const PERIOD_BIND = /^(hx-|phx-|wire:|x-on:|@|v-on:|ng-|data-(action|reflex|method|turbo|remote|confirm))/i
  const periodBound = (e) => [...e.attributes].some((a) => PERIOD_BIND.test(a.name) || SCRIPTED.test(a.name) || PERIOD_WRITE_ATTR.test(a.name))
  const periodSources = (o) => [
    o.getAttribute('aria-label'),
    (o.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (id && document.getElementById(id)?.textContent) || '').join(' '),
    texts(o).seen,
    o.getAttribute('title'),
    ...[...(o.labels || [])].map((l) => l.textContent),
  ].map(one)
  const periodToggle = (el) => {
    if (!SITE || !el || el.hasAttribute('href')) return false
    const role = el.getAttribute('role') || ''
    const tag = el.tagName
    /** @type {Element | null | undefined} */
    let group = null
    /** @type {Element[]} */
    let opts = []
    /** @type {string[]} */
    let labels = []
    if (role === 'radio' || role === 'tab') {
      group = el.parentElement?.closest(role === 'radio' ? '[role=radiogroup]' : '[role=tablist]')
      if (group) opts = [...group.querySelectorAll(`[role=${role}]`)]
    } else if (tag === 'INPUT' && !role && /** @type {HTMLInputElement} */ (el).type === 'radio') {
      const nm = /** @type {HTMLInputElement} */ (el).name
      if (nm) opts = [...document.querySelectorAll('input[type=radio]')].filter((r) => /** @type {HTMLInputElement} */ (r).name === nm && /** @type {HTMLInputElement} */ (r).form === /** @type {HTMLInputElement} */ (el).form)
      if (opts.length === 2) for (group = opts[0].parentElement; group && !group.contains(opts[1]); group = group.parentElement);
    } else if (((tag === 'BUTTON' && !role) || role === 'button') && /^(true|false)$/.test(el.getAttribute('aria-pressed') || '')) {
      group = el.parentElement
      if (group) opts = [...group.children].filter((c) => /^(true|false)$/.test(c.getAttribute('aria-pressed') || ''))
    } else if (role === 'switch') {
      // the switch's own name, if any, must be a period too; the two options are the texts beside it
      const own = one(shownLabel(el))
      if (own && !PERIOD.test(own)) return false
      for (let g = el.parentElement, i = 0; g && g !== document.body && i < 3 && !labels.length; g = g.parentElement, i++) {
        const texts = []
        const w = document.createTreeWalker(g, NodeFilter.SHOW_TEXT)
        for (let t = w.nextNode(); t; t = w.nextNode()) if (!el.contains(t) && one(t.nodeValue) && t.parentElement && getComputedStyle(t.parentElement).display !== 'none') texts.push(one(t.nodeValue))
        if (texts.length) { group = g; labels = texts }
      }
      opts = [el]
    }
    if (!group || !openLayer(group) || opaque(group)) return false
    if (role === 'switch' ? opts.length !== 1 || labels.length !== 2 : opts.length !== 2 || !opts.includes(el)) return false
    // the options are the only controls of their group
    const inGroup = [...group.querySelectorAll(PERIOD_CONTROLS)]
    if (inGroup.length !== opts.length || inGroup.some((c) => !opts.includes(c))) return false
    if (role !== 'switch') labels = opts.map((o) => one(shownLabel(o)))
    if (!labels.every((l) => PERIOD.test(l)) || labels[0].toLowerCase() === labels[1].toLowerCase()) return false
    for (const o of opts) if (o.hasAttribute('href') || [...o.attributes].some((a) => PERIOD_WRITE_ATTR.test(a.name))) return false
    // check round 1 (W3): no form at all, no binding up to <body>, every text source a period, no write word
    if (group.closest('form')) return false
    for (const o of opts) {
      if (/** @type {any} */ (o).form || o.closest('form')) return false
      for (let e = o; e && e !== document.body && e !== document.documentElement; e = e.parentElement) if (periodBound(e)) return false
      if (!periodSources(o).every((x) => !x || PERIOD.test(x))) return false
    }
    const rest = []
    const tw = document.createTreeWalker(group, NodeFilter.SHOW_TEXT)
    for (let t = tw.nextNode(); t; t = tw.nextNode()) { const x = one(t.nodeValue); if (x && !PERIOD.test(x)) rest.push(x) }
    if (rest.length && writeWord(rest.join(' '))) return false
    // not in a form that has a submit control (a newsletter or checkout form): its toggle is part of what it sends
    for (const o of [el, group]) {
      const f = /** @type {HTMLInputElement} */ (o).form || o.closest('form')
      if (f && (f.querySelector(SUBMIT) || [...f.elements].some((x) => x.matches(SUBMIT)))) return false
    }
    return true
  }
  const viewWhy = (el, label, base = location.href) => {
    const tag = el.tagName.toLowerCase()
    const role = el.getAttribute('role') || ''
    if (structuralTab(el, label, base) || structuralNav(el, label, base) || linkMenu(el, label, base) || structuralClose(el, label)) return '' // U8
    if (periodToggle(el)) return '' // loop 4 W3: website runs only
    // U8 (P6, found by its fixture): a link with a role (tab, menuitem) that a framework turns into a write
    // was judged by its role's label rule only, so a neutral label passed it; now it is refused as a plain link is
    if (tag === 'a' && el.hasAttribute('href') && role && [...el.attributes].some((a) => SCRIPTED.test(a.name))) return 'a link that a script handles (it may write)'
    if (tag === 'a' && el.hasAttribute('href') && !role) {
      if (el.hasAttribute('download')) return 'a download link'
      let u
      try { u = new URL(el.getAttribute('href'), base) } catch { return 'a link with no valid address' } // check pass 2 P3-D: against the frozen address
      if (!/^https?:$/.test(u.protocol)) return `a ${u.protocol} link, not a page`
      if (u.origin !== new URL(base).origin) return 'a link to another site'
      if (writeWord(label)) return 'a link whose label says it writes' // U15b P1-2: the full verb list
      // U15b P1-2: a link a framework turns into a write (Rails, Turbo, htmx), or one with a click handler in markup
      if ([...el.attributes].some((a) => SCRIPTED.test(a.name))) return 'a link that a script handles (it may write)'
      // U15b P1-2: a link to this same page with no fragment, or a fragment naming nothing, only runs a script
      if (u.href.replace(/#.*$/, '') === base.replace(/#.*$/, '')) {
        const frag = decodeURIComponent(u.hash.slice(1))
        if (!frag || !(document.getElementById(frag) || document.getElementsByName(frag).length)) return 'a link that stays on this page and only runs a script'
      }
      return ''
    }
    // S14's verbs narrow a tab and a <summary> too (a role=tab "Pay" is not a view)
    if (role === 'tab' || (tag === 'summary' && !role)) return writeWord(label) ? `a ${role || tag} whose label says it writes` : '' // U15b P3-5
    const button = (tag === 'button' && !role) || role === 'button'
    // U15b P2-4, P2-3: a submit or image button in a form submits it, whatever it opens or says
    if ((tag === 'button' || tag === 'input') && /^(submit|image)$/i.test(el.type) && el.form && el.form.method !== 'dialog') return 'a submit button in a form'
    const opens = el.hasAttribute('aria-expanded') || (el.hasAttribute('aria-haspopup') && !/^(false|)$/.test(el.getAttribute('aria-haspopup')))
    if (button && opens && !writeWord(label)) return ''
    if ((button || (tag === 'a' && !el.hasAttribute('href'))) && dialogOf(el) && /^(close|cancel|dismiss|not now|×|✕|✖|x)$/i.test(bare(label) || label)) {
      // U15b P2-3: not when the dialog itself is about a write ("Close this ticket?", "Cancel your order?")
      const d = dialogOf(el)
      const name = (d.getAttribute('aria-label') || '') + ' ' + (d.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (id && document.getElementById(id)?.textContent) || '').join(' ')
      if (writeWord(one(name)) || writeWord(dialogText(d))) return 'a close or cancel button in a dialog about a write'
      return ''
    }
    if (button && opens) return 'a menu or panel opener whose label says it writes'
    if (isToggle(el)) return 'a toggle, option, select or slider (it changes a value)'
    if (/^(input|textarea|select)$/.test(tag) || el.isContentEditable) return 'a field'
    if (button || tag === 'input') return 'a button that is not a menu, tab or dialog close'
    return 'not a link, tab, menu opener or dialog close'
  }

  // U15b P1-1: the interactive element a click on h reaches: the nearest owner, crossing shadow hosts; a
  // <label> on the way hands the click to its control
  const OWNER = 'a[href], button, input, select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=checkbox], [role=switch], [role=radio], [role=combobox], [role=treeitem], [role=slider], [role=gridcell], [contenteditable]:not([contenteditable=false]), [tabindex]:not([tabindex="-1"])'
  const ownerOf = (h) => {
    for (let e = h, i = 0; e && i < 400; i++) {
      if (e.nodeType === 1) {
        if (e.tagName === 'LABEL' && e.control) return e.control
        if (e.matches(OWNER)) return e
      }
      e = e.parentElement || /** @type {any} */ (e.getRootNode?.()).host || null
    }
    return null
  }
  const deepAt = (x, y) => {
    let h = document.elementFromPoint(x, y)
    for (let i = 0; i < 16 && h && h.shadowRoot; i++) { const d = h.shadowRoot.elementFromPoint(x, y); if (!d || d === h) break; h = d }
    return h
  }
  const ownerName = (h) => one(h.getAttribute?.('aria-label') || /** @type {HTMLElement} */ (h).innerText || h.tagName.toLowerCase()).slice(0, 40)

  // S17, U15b P1-1: the interactive owner of the element at the click point, deep through open shadow
  // roots, must be the checked control itself (not a control nested in it, nor one on top of it); an
  // iframe on top is refused (a click there lands in another document)
  function hitCheck(n, x, y) {
    const el = document.querySelector(`[data-taste-ref="${n}"]`)
    if (!el) return { ok: false, why: 'it is gone' }
    const h = deepAt(x, y)
    if (!h) return { ok: false, why: 'nothing is at its point' }
    if (/^(IFRAME|FRAME|OBJECT|EMBED)$/.test(h.tagName)) return { ok: false, why: 'an embedded frame is on top of it' }
    const o = ownerOf(h)
    if (o === el) return { ok: true, why: '' }
    let inside = false
    for (let e = o; e && !inside; e = e.parentElement || /** @type {any} */ (e.getRootNode?.()).host || null) inside = e === el
    return { ok: false, why: inside ? `its centre is on ${JSON.stringify(ownerName(o))}, a control inside it` : `something else is on top at its point (${JSON.stringify(ownerName(o || h))})` }
  }

  // U15b P2-1: between the check and the press the page may change. A one-shot capture listener on
  // window sees pointerdown, mousedown, mouseup and click first; if the target's owner is not the
  // checked control, or (unapproved) is no longer view-only, it stops the event and records why.
  // 1.2.1 U1: the view-only verdict is taken at every trusted event of the press, against the page address
  // as it was when the press was armed: an app that acts on mousedown may change the address, and the
  // same link then read as "stays on this page" (D1). A change the page makes to the control itself
  // during the press is still caught.
  // passed: the events that reached the page before a block (empty: nothing of the press reached it).
  function armClick(n, approved) {
    const el = document.querySelector(`[data-taste-ref="${n}"]`)
    const st = { blocked: '', seen: 0, passed: /** @type {string[]} */ ([]) }
    const base = location.href // check pass 1.2.1 P2-4: the address as it was when the press was checked
    ;/** @type {any} */ (window).__tasteClick?.off()
    const on = (ev) => {
      // the page's own synthetic events neither count nor disarm the guard; one aimed at another control
      // during the press is stopped and ends the press (pass 3 P3-1: a mousedown that relays .click())
      if (!ev.isTrusted) {
        const ut = ev.composedPath ? ev.composedPath()[0] : ev.target
        const uo = ut && ut.nodeType === 1 ? ownerOf(ut) : null
        if (uo !== el) {
          ev.preventDefault()
          ev.stopImmediatePropagation()
          st.blocked ||= `the page sent its own ${ev.type} to ${JSON.stringify(uo ? ownerName(uo) : 'the page')}`
        }
        return
      }
      st.seen++
      const t = ev.composedPath ? ev.composedPath()[0] : ev.target
      const o = t && t.nodeType === 1 ? ownerOf(t) : null
      const view = !st.blocked && !approved && o === el ? viewWhy(o, shownLabel(o), base) : ''
      const why = !o || o !== el ? `the ${ev.type} reached ${JSON.stringify(o ? ownerName(o) : 'the page')}, not the checked control` : view ? `at the ${ev.type}, it was ${view}` : ''
      if (why || st.blocked) {
        ev.preventDefault()
        ev.stopImmediatePropagation()
        st.blocked ||= why
      } else st.passed.push(ev.type)
      if (ev.type === 'click') off()
    }
    const types = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']
    /** @type {any} */
    const w = window
    const api = { off: () => {}, st }
    api.off = () => { for (const t of types) removeEventListener(t, on, true) }
    const off = () => api.off()
    for (const t of types) addEventListener(t, on, true)
    w.__tasteClick = api
    return true
  }
  // U15b P3-3: text goes only into the checked field: a one-shot capture beforeinput listener stops
  // any input whose target (deep, through shadow roots) is not it, and records that
  function armType(n) {
    const el = document.querySelector(`[data-taste-ref="${n}"]`)
    /** @type {any} */
    const w = window
    w.__tasteType?.off()
    const st = { blocked: '' }
    const on = (ev) => {
      const t = ev.composedPath ? ev.composedPath()[0] : ev.target
      const node = t && t.nodeType === 3 ? t.parentElement : t
      let inside = false
      for (let e = node; e && !inside; e = e.parentElement || e.getRootNode?.().host || null) inside = e === el
      if (!inside) {
        ev.preventDefault()
        ev.stopImmediatePropagation()
        st.blocked ||= `the text was going into ${JSON.stringify(node && node.nodeType === 1 ? ownerName(node) : 'the page')}, not the checked field`
      }
    }
    addEventListener('beforeinput', on, true)
    w.__tasteType = { st, off: () => removeEventListener('beforeinput', on, true) }
    return true
  }
  function typeGuard() {
    /** @type {any} */
    const w = window
    if (!w.__tasteType) return { blocked: '' }
    w.__tasteType.off()
    const st = w.__tasteType.st
    delete w.__tasteType
    return st
  }
  function clickGuard() {
    const api = /** @type {any} */ (window).__tasteClick
    if (!api) return { blocked: '', seen: -1 }
    api.off()
    return api.st
  }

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

  // U15b P2-6: a control's context: its row, list item or article's text, and a hash of its own markup,
  // so a code for one "Delete" does not pass the "Delete" of another row
  const ctxOf = (el) => {
    const row = el.closest('tr, [role=row], li, [role=listitem], article')
    const html = el.outerHTML.replace(/\s*data-taste-ref="[^"]*"/g, '')
    let h = 0x811c9dc5
    for (let i = 0; i < html.length; i++) h = Math.imul(h ^ html.charCodeAt(i), 0x01000193) >>> 0
    return `${row ? one(row.innerText || row.textContent).slice(0, 80) : ''}\u0000${h.toString(16)}`
  }

  // all: off-screen too. only: describe control n as numbered by the last look, renumbering nothing.
  function controls(all, only, ref) {
    // U9 Figma #9: rows, grid cells and tree items are listed even at tabindex=-1 (layers, file cards):
    // a click on one still goes through viewWhy, which asks for a code
    const sel = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=checkbox], [role=switch], [role=radio], [role=combobox], [role=treeitem], [role=row], [role=gridcell], [role=slider], [contenteditable=""], [contenteditable=true], [tabindex]:not([tabindex="-1"])'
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
    const describe = (el, r, n) => {
      const tag = el.tagName.toLowerCase()
      const label = shownLabel(el)
      const st = []
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') st.push('disabled')
      if (el.getAttribute('aria-selected') === 'true' || (el.getAttribute('aria-current') && el.getAttribute('aria-current') !== 'false')) st.push('selected')
      if (el.getAttribute('aria-expanded') === 'true') st.push('expanded')
      if (el.checked || el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true') st.push('on')
      const why = secret(el) ? '' : viewWhy(el, label) // S17: '' when view-only (a 🔒 field is refused outright instead)
      return {
        n,
        kind: one(el.getAttribute('role')).slice(0, 30) || (tag === 'input' ? 'input:' + (el.type || 'text') : tag === 'a' ? 'link' : tag),
        label: label.slice(0, 70),
        href: tag === 'a' ? one(el.getAttribute('href')).slice(0, 90) : undefined,
        box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        why,
        writes: !!why, // S17: ⚠ = not view-only: E refuses it with a code (S18)
        verb: writeWord(label) || isToggle(el), // R-11: its label says it writes (or it is a toggle): its shortcut is not free either
        secret: secret(el),
        state: st,
        sel: selOf(el),
        ctx: ctxOf(el), // U15b P2-6: which item it belongs to, for the approval code
        keys: keysOf(el, label),
      }
    }
    if (only != null) {
      let el = document.querySelector(`[data-taste-ref="${only}"]`)
      // B1: an icon-only control's stored label is a placeholder ("(icon: …)") or empty: its selector
      // alone finds it; otherwise the label shown now must match the stored one
      const nameless = !ref || !ref.label || /^\(icon\b/.test(ref.label)
      const same = (e) => nameless || shownLabel(e) === ref.label
      // re-rendered since the last look (or numbered over by another command): find it again by its
      // selector first, then by its label, and mark it with its old number
      if (ref && (!el || !same(el))) {
        let found = null
        try { found = ref.sel ? document.querySelector(ref.sel) : null } catch {}
        if (found && !nameless && !same(found)) found = null
        if (!found && !nameless) found = [...document.querySelectorAll(sel)].find(same) || null
        if (found) {
          if (el) el.removeAttribute('data-taste-ref')
          for (const e of document.querySelectorAll(`[data-taste-ref="${only}"]`)) e.removeAttribute('data-taste-ref')
          found.setAttribute('data-taste-ref', String(only))
          el = found
        } else if (el && !same(el)) el = null
      }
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
    // C4: a layer counts as open only when a person sees it (size, on screen, not hidden or transparent)
    const layerShown = (e) => {
      const r = e.getBoundingClientRect()
      if (r.width < 2 || r.height < 2 || !inView(r) || e.hidden || getComputedStyle(e).visibility === 'hidden') return false
      for (let p = e; p && p !== document.documentElement; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.display === 'none' || +cs.opacity === 0) return false }
      return true
    }
    const open = [...document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true], [role=menu], [role=listbox], [role=tooltip], [popover]:popover-open')]
      .filter(layerShown)
      .map((e) => one(e.getAttribute('role')).slice(0, 30) || e.tagName.toLowerCase())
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
    const search = isSearch(el)
    // S2: a textarea or contenteditable outside a form is a composer (chat, comment): Enter sends it
    const composer = !search && !form && (el.isContentEditable || el.tagName === 'TEXTAREA')
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, box: { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }, inForm: !!form, search, searchCombo: searchCombo(el), editable: el.isContentEditable || /^(input|textarea)$/i.test(el.tagName), composer }
  }

  // P2-1: what really has focus. document.activeElement stops at a shadow host or a frame: follow
  // shadowRoot.activeElement and a same-origin frame's document; a cross-origin frame cannot be read,
  // so the walk stops there and reports the frame. A frame whose src, name or title looks like
  // payment marks everything in it as payment (🔒), whatever its origin.
  const PAYMENT_FRAME = /card|payment|checkout|stripe|braintree|adyen/i
  const deepFocus = () => {
    let el = /** @type {any} */ (document.activeElement)
    let payment = false
    for (let i = 0; i < 32 && el; i++) {
      if (el.shadowRoot?.activeElement) { el = el.shadowRoot.activeElement; continue }
      if (/^(IFRAME|FRAME)$/.test(el.tagName)) {
        if (PAYMENT_FRAME.test([el.getAttribute('src'), el.name, el.title].join(' '))) payment = true
        let doc = null
        try { doc = el.contentDocument } catch {}
        if (!doc) return { el: null, frame: el, payment }
        el = doc.activeElement
        continue
      }
      break
    }
    return { el, frame: null, payment }
  }

  function focusContext() {
    const deep = deepFocus()
    if (deep.frame) {
      // P2-1: focus is inside a cross-origin frame: nothing in it can be read, so nothing is assumed
      const label = one(deep.frame.title || deep.frame.name || deep.frame.getAttribute('src') || 'embedded frame').slice(0, 60)
      return { editable: false, keyed: false, inForm: false, search: false, active: '', sel: selOf(deep.frame), label, tag: 'iframe', type: '', writes: false, secret: deep.payment, frame: 'cross-origin', wall: loginState().wall }
    }
    const el = /** @type {HTMLInputElement | null} */ (deep.el)
    if (!el || el === el.ownerDocument.body) return { editable: false, keyed: false, inForm: false, search: false, active: '', sel: '', label: '', secret: deep.payment, wall: loginState().wall }
    // pass 4 P1-2: the label look shows (an icon-only control's "(icon: …)" hint included)
    const label = (shownLabel(el) || el.getAttribute('aria-label') || el.innerText || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 60)
    const search = isSearch(el)
    // P1-2: a field takes text (a checkbox, radio, range or select does not: a key changes its value)
    const editable = el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|reset|image|file|color)$/i.test(el.type))
    const name = one(labelOf(el)).slice(0, 70)
    // P1-2: Space, Enter or an arrow on a toggle, select, slider, option or radio group changes its
    // value: a click on it, guarded like one, whether or not it is a form field
    const keyed = isToggle(el) || /^(slider|option|spinbutton|radiogroup|listbox|combobox|menuitem|menuitemcheckbox|menuitemradio|treeitem|gridcell)$/.test(el.getAttribute('role') || '') || (el.tagName === 'INPUT' && /^(range|number)$/.test(el.type)) || !!el.closest('[role=radiogroup], [role=listbox]')
    // Enter or Space on a focused control is a click on it: the same guard as clicking it (R-11)
    const writes = keyed ? !inViewScope(el) || writesOf(el, name) : !editable && writesOf(el, name)
    // S1: a focused 🔒 field takes no characters from a key either; S9: nor any field behind a login wall
    // S17: a sel and the active suggestion, so key and type bind approvals and check Enter
    return { editable, keyed, inForm: !!el.closest('form'), postForm: !!(el.form && el.form.method === 'post'), search, searchCombo: searchCombo(el), picks: el.getAttribute('role') === 'combobox' || !!el.closest('[role=combobox]') || /^(list|both)$/.test(el.getAttribute('aria-autocomplete') || '') || (!search && !!el.getAttribute('aria-activedescendant')) || !!el.closest('[role=listbox]:not([hidden]), [role=menu]:not([hidden]), [role=tree]:not([hidden]), [role=grid]:not([hidden])'), active: el.getAttribute('aria-activedescendant') || '', sel: el.ownerDocument === document && el.getRootNode() === document ? selOf(el) : '', label, tag: el.tagName.toLowerCase(), type: el.type || '', writes, secret: deep.payment || secret(el), frame: el.ownerDocument !== document ? 'same-origin' : '', wall: loginState().wall }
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

  // Loop 4 F-01, W2: a bot challenge or an access-denied page, only detected, never answered. Signals:
  // - an interstitial title ("Just a moment", "Attention Required", "Access denied", "Verify you are human"…);
  // - a known challenge element (#challenge-form, #cf-challenge-running, #px-captcha…);
  // - on a short page (under 2000 characters of text): a challenge frame (challenges.cloudflare.com,
  //   hCaptcha, reCAPTCHA) or words asking to prove you are human (a form's captcha on a full page is not a wall);
  // - the main document answered 403, 429 or 503 with a near-empty page (under 600 characters).
  function challengeState() {
    const title = one(document.title)
    const text = document.body ? one(document.body.innerText) : ''
    const short = text.length < 2000
    const nav = /** @type {any} */ (performance.getEntriesByType('navigation')[0])
    const status = nav && typeof nav.responseStatus === 'number' ? nav.responseStatus : 0
    const ctitle = /^(just a moment|attention required|access denied|verify you are human|are you a robot|security check|checking your browser|one more step|pardon our interruption|request blocked|403 forbidden|access to this page has been denied)\b/i.test(title)
    const cel = !!document.querySelector('#challenge-form, #challenge-running, #cf-challenge-running, #challenge-stage, #cf-wrapper #cf-error-details, #px-captcha, #sec-if-cpt-container')
    const cframe = short && !!document.querySelector('iframe[src*="challenges.cloudflare.com"], iframe[src*="hcaptcha.com"], iframe[src*="recaptcha"], iframe[src*="captcha-delivery.com"]')
    const ctext = short && /verify (that )?you are (a )?human|are you a robot|unusual traffic from your|enable javascript and cookies to continue|checking if the site connection is secure|access (to this page )?(has been )?denied|you have been blocked|press (&|and) hold/i.test(text)
    const cstatus = [403, 429, 503].includes(status) && text.length < 600
    const signals = [ctitle && 'challenge page title', cel && 'challenge element', cframe && 'challenge frame', ctext && 'asks to prove you are human or says access is denied', cstatus && `HTTP ${status} with a near-empty page`].filter(Boolean)
    return { challenge: signals.length > 0, signals, status, url: location.href, title: title.slice(0, 100) }
  }

  // Loop 4 F-02: the site's own map when it has no sitemap: same-host http(s) links in the header, the
  // navigation and the footer (landmark tags or roles), once each, without fragments. Text is capped at 60.
  function siteLinks() {
    const out = new Map()
    // 1.4.2: a menu drawn as a dialog or a plain block outside the header counts too, open or closed
    const landmarks = 'header, nav, footer, [role=banner], [role=navigation], [role=contentinfo], [role=menu], [role=menubar]'
    const loose = 'dialog, [role=dialog], [id*="menu" i], [class*="menu" i], [class*="navbar" i]'
    // <body class="has-menu"> or a wrapper named so holds the whole page, and is no menu
    const holdsPage = new Map()
    const zoneOf = (/** @type {Element} */ a) => {
      const z = a.closest(landmarks)
      if (z) return z
      for (let e = a.closest(loose); e; e = e.parentElement?.closest(loose) ?? null) {
        if (!holdsPage.has(e)) holdsPage.set(e, e.matches('html, body') || !!e.querySelector('main, [role=main], h1, footer'))
        if (!holdsPage.get(e)) return e
      }
      return null
    }
    for (const a of document.querySelectorAll('a[href]')) {
      const z = zoneOf(a)
      if (!z) continue
      let u
      try { u = new URL(a.getAttribute('href'), location.href) } catch { continue }
      if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, '') !== location.hostname.replace(/^www\./, '') || a.hasAttribute('download')) continue
      u.hash = ''
      const where = z.closest('footer, [role=contentinfo]') ? 'footer' : 'nav'
      if (u.href.length > 300) continue
      if (!out.has(u.href)) out.set(u.href, { href: u.href, text: one(/** @type {HTMLElement} */ (a).innerText || a.getAttribute('aria-label') || '').slice(0, 60), where })
      if (out.size >= 400) break
    }
    return [...out.values()]
  }

  const probes = { loginState, controls, overlay, refInfo, focusContext, styleOf, sameSiteLinks, hitCheck, armClick, clickGuard, armType, typeGuard, challengeState, siteLinks }
  return probes[name](...args)
}
