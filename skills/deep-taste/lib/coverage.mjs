// @ts-check
// E coverage (R-03): how much of R/map.md the walk has seen, from map.md's rows and snaps.jsonl.
//
// A row counts as
//   skipped    when its Status cell says `skipped: <reason>` with a reason. A bare `skipped` does
//              not count: the row is judged as below, and the output notes it.
//   visited    when its Status cell names a snap (`snap 07`, `snaps 07, 08`, `same as snap 3`),
//              or when a snap matches the row: the snap's name or its URL path holds the row's
//              Area or one of its Where entries as whole words (lowercased, punctuation, arrows and
//              quotes dropped, at least 3 characters: Area "Time" is not matched by "timeline
//              view"); the Where cell is split on ·, commas and semicolons (B5). A Where entry that
//              starts with "/" is matched against the URL path as a contiguous run of segments
//              anywhere in it (C5): "/v/g" matches /9012345/v/g/abc; "…", "..." or "*" stand for
//              any segments in between ("/cli/…/changes").
//   unvisited  otherwise.
// coverage % = (visited + skipped) / rows, rounded. The next unvisited rows are in map order.
// coverageSummary is the one place this is computed; E merge can print the same summary.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA_NOTE, quote } from './digest-format.mjs'

/**
 * @typedef {{ area: string, where: string[], states: string, source: string, status: string, state: 'visited' | 'skipped' | 'unvisited', by: string }} Row
 * @typedef {{ rows: Row[], visited: number, skipped: number, unvisited: number, pct: number, next: Row[], bareSkips: Row[] }} Coverage
 */

export const NO_MAP = "Run `docs <product-url> <run>` first, or write `map.md` in the run folder from the app's navigation."

/** A cell's text: a JSON-quoted string is unquoted; \| is a literal bar. @param {string} c */
function unquote(c) {
  const t = c.trim().replace(/\\\|/g, '|')
  if (/^".*"$/.test(t)) {
    try {
      return String(JSON.parse(t))
    } catch {}
  }
  return t.replace(/^`(.*)`$/, '$1')
}

/** B5: a Where cell's entries: split on ·, commas and semicolons outside quotes and backticks. @param {string} cell */
function splitWhere(cell) {
  const out = []
  let cur = '', q = ''
  for (const ch of cell) {
    if (q) { cur += ch; if (ch === q) q = ''; continue }
    if (ch === '"' || ch === '`') { q = ch; cur += ch; continue }
    if (ch === '·' || ch === ',' || ch === ';') { out.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  out.push(cur.trim())
  return out.filter(Boolean)
}

/**
 * C5: does a Where path match a URL path? Its segments must appear as a contiguous run anywhere in
 * the URL's segments; "…", "..." or "*" segments stand for any number of segments in between.
 * @param {string} where @param {string[]} segs the URL path's segments, lowercased
 */
export function pathMatch(where, segs) {
  const parts = where.toLowerCase().split(/[?#]/)[0].split('/').map((s) => s.trim()).filter(Boolean)
  const runs = []
  let run = []
  for (const p of parts) {
    if (/^(…|\.\.\.|\*+)$/.test(p)) { if (run.length) runs.push(run); run = [] } else run.push(p.replace(/^…|…$/g, ''))
  }
  if (run.length) runs.push(run)
  if (!runs.length) return false
  let from = 0
  for (const r of runs) {
    let at = -1
    for (let i = from; i + r.length <= segs.length; i++) if (r.every((p, j) => segs[i + j] === p)) { at = i; break }
    if (at < 0) return false
    from = at + r.length
  }
  return true
}

/**
 * The rows of map.md's table(s): every line that starts with |, except the header and separator.
 * @param {string} text
 * @returns {Omit<Row, 'state' | 'by'>[]}
 */
export function parseMap(text) {
  const rows = []
  for (const line of text.split(/\r?\n/)) {
    if (!/^\s*\|/.test(line)) continue
    const cells = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|\s*$/, '').split(/(?<!\\)\|/).map((c) => c.trim())
    if (cells.length < 2 || /^:?-{2,}:?$/.test(cells[0]) || /^area$/i.test(cells[0])) continue
    const [area = '', where = '', states = '', source = '', status = ''] = cells
    const a = unquote(area)
    if (!a) continue
    rows.push({
      area: a,
      where: splitWhere(where).map(unquote).filter(Boolean),
      states: unquote(states),
      source: unquote(source),
      status: unquote(status),
    })
  }
  return rows
}

/** Lowercase words only. @param {string} s */
const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/**
 * @param {string} run
 * @returns {Coverage}
 * @throws when the run has no map.md (F-12)
 */
export function coverageSummary(run) {
  const mapFile = join(run, 'map.md')
  if (!existsSync(mapFile)) throw new Error(`No map.md in ${run}. ${NO_MAP}`)
  const snapsFile = join(run, 'snaps.jsonl')
  /** @type {{ index?: number, name?: string, url?: string }[]} */
  const snaps = existsSync(snapsFile)
    ? readFileSync(snapsFile, 'utf8')
        .split('\n')
        .filter((l) => l.trim())
        .flatMap((l) => {
          try {
            return [JSON.parse(l)]
          } catch {
            return []
          }
        })
    : []
  const seen = snaps.map((s) => {
    let path = ''
    try {
      path = decodeURIComponent(new URL(String(s.url)).pathname).toLowerCase()
    } catch {}
    return { label: `snap ${String(s.index ?? '?').padStart(2, '0')}`, name: ` ${words(String(s.name ?? ''))} `, path, segs: path.split('/').filter(Boolean), pathWords: ` ${words(path)} ` }
  })
  /** @type {Row[]} */
  const rows = parseMap(readFileSync(mapFile, 'utf8')).map((r) => {
    if (/^\s*skipped\s*:\s*\S/i.test(r.status)) return { ...r, state: 'skipped', by: r.status }
    if (/\bsnaps?\s*#?\d+/i.test(r.status)) return { ...r, state: 'visited', by: r.status }
    const keys = [r.area, ...r.where.filter((w) => !w.startsWith('/'))].map(words).filter((k) => k.length >= 3)
    const paths = r.where.filter((w) => w.startsWith('/') && w.length > 1).map((w) => w.split(/\s/)[0])
    const hit = seen.find((s) => keys.some((k) => s.name.includes(` ${k} `) || s.pathWords.includes(` ${k} `)) || paths.some((p) => pathMatch(p, s.segs)))
    return hit ? { ...r, state: 'visited', by: hit.label } : { ...r, state: 'unvisited', by: '' }
  })
  const count = (st) => rows.filter((r) => r.state === st).length
  const visited = count('visited')
  const skipped = count('skipped')
  return {
    rows,
    visited,
    skipped,
    unvisited: count('unvisited'),
    pct: rows.length ? Math.round((100 * (visited + skipped)) / rows.length) : 0,
    next: rows.filter((r) => r.state === 'unvisited').slice(0, 10),
    bareSkips: rows.filter((r) => r.state !== 'skipped' && /^\s*skipped\b/i.test(r.status)),
  }
}

/** The summary as text: counts, then each group, then what to walk next. @param {Coverage} c */
export function coverageText(c) {
  const lines = [DATA_NOTE, `Coverage: ${c.pct}% of ${c.rows.length} modules (${c.visited} visited, ${c.skipped} skipped, ${c.unvisited} unvisited).`]
  const group = (title, st) => {
    const list = c.rows.filter((r) => r.state === st)
    // C5: the reason is shown whole (up to 400 characters), parentheses and all
    if (list.length) lines.push(`${title}:`, ...list.map((r) => `- ${quote(r.area, 140)}${r.by ? ` (${r.by.replace(/[\u0000-\u001f]/g, ' ').slice(0, 400)})` : ''}`))
  }
  group('Visited', 'visited')
  group('Skipped', 'skipped')
  if (c.bareSkips.length) lines.push(`Note: ${c.bareSkips.length} row(s) say "skipped" with no reason and are not counted as skipped: ${c.bareSkips.map((r) => quote(r.area, 140)).join(', ')}. Write \`skipped: <reason>\` (paid plan, admin only, needs real data, destructive, not in this account).`)
  if (c.next.length) lines.push('Next unvisited, in map order:', ...c.next.map((r, i) => `${i + 1}. ${quote(r.area, 140)}${r.where.length ? ' · ' + r.where.slice(0, 3).map((w) => quote(w, 160)).join(' · ') : ''}`))
  else if (c.rows.length) lines.push('Every module is visited or skipped.')
  else lines.push('map.md has no rows yet.')
  return lines.join('\n')
}

/** E coverage <run>. @param {string} run */
export function coverage(run) {
  console.log(coverageText(coverageSummary(run)))
}
