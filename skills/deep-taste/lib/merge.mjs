// @ts-check
// Every snap of a run into one app-wide digest: app-digest.md and app-digest.json.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** @param {string} run */
export async function merge(run) {
  const root = join(run, 'snaps')
  const dirs = existsSync(root) ? readdirSync(root).filter((d) => existsSync(join(root, d, 'digest.json'))).sort() : []
  if (!dirs.length) throw new Error('No snaps yet. Snap each distinct screen and state first.')
  const snaps = dirs.map((d) => ({ dir: d, ...JSON.parse(readFileSync(join(root, d, 'digest.json'), 'utf8')) }))
  const N = snaps.length
  const cats = { type: 'Type (family · size/line · weight · tracking · tag), by characters', ink: 'Text colours, by characters', fill: 'Fills, by area', lines: 'Borders', radius: 'Radii', shadow: 'Shadows', gradients: 'Gradients', filters: 'Filters', spacing: 'Spacing values', maxWidths: 'Max widths', transitions: 'Transitions', animations: 'Animations' }
  const agg = {}
  for (const c of Object.keys(cats)) {
    const m = new Map()
    for (const s of snaps)
      for (const r of s[c] || []) {
        const e = m.get(r.value) ?? { w: 0, on: new Set(), sample: r.sample }
        e.w += r.weight
        e.on.add(s.snap?.name || s.dir)
        m.set(r.value, e)
      }
    agg[c] = [...m].map(([value, e]) => ({ value, weight: e.w, screens: e.on.size, only: e.on.size === 1 ? [...e.on][0] : undefined, sample: e.sample })).sort((a, b) => b.screens - a.screens || b.weight - a.weight)
  }
  const union = (key) => {
    const m = new Map()
    for (const s of snaps) for (const v of s[key] || []) m.set(v, (m.get(v) || 0) + 1)
    return [...m].sort((a, b) => b[1] - a[1])
  }
  const fonts = union('fontsLoaded')
  const vars = union('vars')
  const keyframes = union('keyframes')
  const themes = [...new Set(snaps.map((s) => s.colorScheme + (s.snap?.theme ? ' (emulated ' + s.snap.theme + ')' : '')))]
  const mark = (r) => (r.screens / N >= 0.5 ? '●' : r.screens === 1 ? '○' : '◐')
  const sec = (c, n) =>
    agg[c].length ? `\n## ${cats[c]}\n` + agg[c].slice(0, n).map((r) => `- ${mark(r)} ${r.value}  ×${r.weight} · ${r.screens}/${N} screens${r.only ? ' (only: ' + r.only + ')' : ''}${r.sample && c === 'type' ? `  "${r.sample}"` : r.sample && /radius|shadow/.test(c) ? `  (${r.sample})` : ''}`).join('\n') + '\n' : ''
  const statesDir = join(run, 'states')
  const stateNotes = existsSync(statesDir) ? readdirSync(statesDir).filter((d) => existsSync(join(statesDir, d, 'states.md'))).map((d) => readFileSync(join(statesDir, d, 'states.md'), 'utf8').trim()) : []
  const md = [
    `# App digest · ${N} screens`,
    '● on half the screens or more: the system. ◐ on several. ○ on one screen only: a local choice, or a state.',
    `Colour schemes seen: ${themes.join(', ')}`,
    '\n## Screens\n' + snaps.map((s) => `- ${s.dir}: ${s.title} · ${s.url}${s.snap?.open?.length ? ' · open: ' + s.snap.open.join(', ') : ''}${s.snap?.note ? ' · ' + s.snap.note : ''}`).join('\n'),
    fonts.length ? '\n## Fonts loaded\n' + fonts.map(([v, k]) => `- ${v} · ${k}/${N}`).join('\n') : '',
    sec('type', 36), sec('ink', 16), sec('fill', 18), sec('lines', 12), sec('radius', 14), sec('shadow', 12), sec('gradients', 8), sec('filters', 8), sec('spacing', 20), sec('maxWidths', 8), sec('transitions', 14), sec('animations', 10),
    keyframes.length ? '\n## Keyframes used\n' + keyframes.slice(0, 20).map(([v, k]) => `- ${v} · ${k}/${N}`).join('\n') : '',
    vars.length ? '\n## Root variables\n' + vars.slice(0, 160).map(([v, k]) => `- ${v} · ${k}/${N}`).join('\n') : '',
    stateNotes.length ? '\n## Control states (forced through DevTools)\n' + stateNotes.join('\n\n') : '',
  ].join('\n')
  writeFileSync(join(run, 'app-digest.md'), md)
  writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ screens: snaps.map((s) => ({ dir: s.dir, url: s.url, title: s.title, snap: s.snap })), fonts, vars, keyframes, ...agg }, null, 2))
  const sys = (c) => agg[c].filter((r) => r.screens / N >= 0.5).length
  console.log(`${join(run, 'app-digest.md')}\n${N} screens · system values (on ≥ half): ${sys('type')} type styles, ${sys('ink')} inks, ${sys('fill')} fills, ${sys('radius')} radii, ${sys('shadow')} shadows, ${sys('transitions')} transitions · ${stateNotes.length} control state sets`)
}
