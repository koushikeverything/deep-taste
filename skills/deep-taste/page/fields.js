// @ts-check
// Runs in the page: the first visible text-like input, select or textarea that is safe to type a sample
// into, and up to 2 visible disabled controls. Kept in window.__tasteField / __tasteDisabled.
// Never offered: password, hidden or file inputs, anything that looks like a card, code, one-time
// code, account, sign-in or security field by any attribute or label, whatever its type says, or any
// field in a form that also holds such a field. window.__tasteSafe is re-checked before the sample.
(() => {
  const shown = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 8 && r.height > 8 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0 }
  const SENSITIVE = /pass|pwd|card|credit|\bcc|cvc|cvv|csc|otp|one.?time|code|pin\b|ssn|social|security|iban|account|routing|secret|token|mfa|2fa|verif|auth|api.?key|expir|\bexp\b|dob|birth|tax/i
  const TEXTY = ['text', 'email', 'search', 'url', 'tel', 'number', '']
  const labelledBy = (el) => (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (id && document.getElementById(id)?.textContent) || '').join(' ')
  const hint = (el) => [...el.attributes].map((a) => `${a.name}=${a.value}`).concat(el.type, [...(el.labels || [])].map((l) => l.textContent), labelledBy(el)).join(' ')
  const sensitive = (el) => el.type === 'password' || el.type === 'hidden' || el.type === 'file' || SENSITIVE.test(hint(el))
  const safe = (el) => {
    if (el.disabled || el.readOnly || sensitive(el)) return false
    if (el.form && [...el.form.elements].some((c) => c.type !== 'hidden' && sensitive(c))) return false
    return el.tagName !== 'INPUT' || TEXTY.includes(el.getAttribute('type') ? el.type : '')
  }
  const field = [...document.querySelectorAll('input, select, textarea')].find((el) => shown(el) && safe(el)) || null
  const disabled = [...document.querySelectorAll('button, input, select, textarea, a, [role=button]')].filter((el) => shown(el) && (el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true')).slice(0, 2)
  // @ts-ignore: page globals the state shots read back
  window.__tasteField = field; window.__tasteDisabled = disabled; window.__tasteSafe = safe
  const label = (el) => (el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.placeholder || el.name || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 30)
  return { field: field && { kind: field.tagName.toLowerCase(), types: field.tagName !== 'SELECT', label: label(field) }, disabled: disabled.map(label) }
})()
