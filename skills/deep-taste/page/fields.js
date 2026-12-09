// @ts-check
// Runs in the page: the first visible text-like input, select or textarea that is safe to type a sample
// into, and up to 2 visible disabled controls. Kept in window.__tasteField / __tasteDisabled.
// Never offered: password, hidden or file inputs, or anything that looks like a card, code, one-time
// code, account or security field, whatever its type says.
(() => {
  const shown = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 8 && r.height > 8 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0 }
  const SENSITIVE = /pass|card|cc-|cvc|cvv|csc|otp|one.?time|code|pin\b|ssn|social|security|iban|account|routing|secret|token/i
  const TEXTY = ['text', 'email', 'search', 'url', 'tel', 'number', '']
  const safe = (el) => {
    if (el.disabled || el.readOnly) return false
    const hint = [el.type, el.name, el.id, el.autocomplete, el.placeholder, el.getAttribute('aria-label'), el.labels?.[0]?.textContent].join(' ')
    if (SENSITIVE.test(hint)) return false
    return el.tagName !== 'INPUT' || TEXTY.includes(el.getAttribute('type') ? el.type : '')
  }
  const field = [...document.querySelectorAll('input, select, textarea')].find((el) => shown(el) && safe(el)) || null
  const disabled = [...document.querySelectorAll('button, input, select, textarea, a, [role=button]')].filter((el) => shown(el) && (el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true')).slice(0, 2)
  // @ts-ignore: page globals the state shots read back
  window.__tasteField = field; window.__tasteDisabled = disabled
  const label = (el) => (el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.placeholder || el.name || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 30)
  return { field: field && { kind: field.tagName.toLowerCase(), types: field.tagName !== 'SELECT', label: label(field) }, disabled: disabled.map(label) }
})()
