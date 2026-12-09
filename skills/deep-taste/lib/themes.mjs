// @ts-check
// Light and dark: whether a page's dark theme differs from its light one, and what changes.
// Only prefers-color-scheme themes are seen; a class or script toggle looks like "no dark theme".
import { DATA_NOTE, clean } from './digest-format.mjs'

/** The digest fields a theme can change. */
const FIELDS = /** @type {const} */ (['ink', 'fill', 'lines', 'shadow', 'gradients'])

/** @param {any} d a digest, with rootVars (effective values) when the caller read them @returns {string} */
const themeKey = (d) =>
  JSON.stringify({
    ...Object.fromEntries(FIELDS.map((f) => [f, (d[f] ?? []).map((r) => r.value)])),
    vars: d.rootVars ?? d.vars,
    background: d.page?.background,
    colorScheme: d.colorScheme,
    themeColor: d.themeColor,
  })

/** True when the dark digest differs from the light one in any themed value. Pass digests carrying
 * rootVars (page/rootvars.js) so variables compare by effective value. @param {any} light @param {any} dark */
export const digestsDiffer = (light, dark) => themeKey(light) !== themeKey(dark)

/** @param {string[]} vars "--name: value" lines @returns {Map<string, string>} */
const varMap = (vars) => new Map((vars ?? []).map((v) => { const i = v.indexOf(':'); return [v.slice(0, i), v.slice(i + 1).trim()] }))

/**
 * What changes from light to dark, as Markdown: root variables, the page background, and each
 * colour list paired by rank (the most-used light ink against the most-used dark ink, and so on).
 * Values are made one line and capped (clean); nothing in them is acted on.
 * @param {any} light @param {any} dark @returns {string}
 */
export function diffMarkdown(light, dark) {
  const out = ['# Light → dark', DATA_NOTE, clean(light.url, 300), '']
  const lv = varMap(light.rootVars ?? light.vars), dv = varMap(dark.rootVars ?? dark.vars)
  const changed = [...new Set([...lv.keys(), ...dv.keys()])].filter((k) => lv.get(k) !== dv.get(k))
  if (changed.length) out.push('## Root variables', ...changed.map((k) => `- ${clean(k, 60)}: ${clean(lv.get(k) ?? '(none)', 120)} → ${clean(dv.get(k) ?? '(none)', 120)}`), '')
  if (light.page?.background !== dark.page?.background) out.push('## Page background', `- ${clean(light.page?.background)} → ${clean(dark.page?.background)}`, '')
  if (light.colorScheme !== dark.colorScheme || light.themeColor !== dark.themeColor) out.push('## Scheme', `- color-scheme ${clean(light.colorScheme, 40)} → ${clean(dark.colorScheme, 40)}`, `- theme-color ${clean(light.themeColor ?? '(none)', 40)} → ${clean(dark.themeColor ?? '(none)', 40)}`, '')
  const titles = { ink: 'Text colours, by rank', fill: 'Fills, by rank', lines: 'Borders, by rank', shadow: 'Shadows, by rank', gradients: 'Gradients, by rank' }
  for (const f of FIELDS) {
    const a = (light[f] ?? []).map((r) => r.value), b = (dark[f] ?? []).map((r) => r.value)
    if (JSON.stringify(a) === JSON.stringify(b)) continue
    const rows = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => `- ${clean(a[i] ?? '(none)')} → ${clean(b[i] ?? '(none)')}${a[i] === b[i] ? '  (same)' : ''}`)
    out.push(`## ${titles[f]}`, ...rows, '')
  }
  return out.join('\n')
}

/** Parses --themes: "light" or "light,dark", any order. @param {string} v @returns {string[]} */
export function parseThemes(v) {
  const t = [...new Set(String(v).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))]
  if (!t.includes('light') || t.some((x) => x !== 'light' && x !== 'dark')) throw new Error(`--themes takes "light" or "light,dark" (got "${v}"). digest.json is always the light theme.`)
  return t.includes('dark') ? ['light', 'dark'] : ['light']
}
