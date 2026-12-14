// @ts-check
// What a product publishes about its own pages: for now its sitemap, grouped by template.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { pattern } from './walk.mjs'

/** @param {string} url @param {string} [out] @param {number} [max] */
export async function sitemap(url, out, max) {
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url
  const origin = new URL(url).origin
  const get = async (u) => {
    const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; deep-taste)' }, redirect: 'follow' })
    if (!r.ok) return ''
    const buf = Buffer.from(await r.arrayBuffer())
    return /\.gz$/i.test(u) || (buf[0] === 0x1f && buf[1] === 0x8b) ? gunzipSync(buf).toString('utf8') : buf.toString('utf8')
  }
  let queue = []
  const robots = await get(origin + '/robots.txt').catch(() => '')
  for (const m of robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)) queue.push(m[1])
  if (!queue.length) queue = [origin + '/sitemap.xml', origin + '/sitemap_index.xml']
  const seen = new Set()
  const urls = []
  while (queue.length && seen.size < 60 && urls.length < max) {
    const u = queue.shift()
    if (seen.has(u)) continue
    seen.add(u)
    const xml = await get(u).catch(() => '')
    const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) => m[1].replace(/&amp;/g, '&'))
    if (/<sitemapindex/i.test(xml)) queue.push(...locs)
    else urls.push(...locs.slice(0, max - urls.length))
  }
  if (!urls.length) {
    console.log(`No sitemap found for ${origin}. Map the site from its navigation instead (open, then links).`)
    return
  }
  const groups = new Map()
  for (const u of urls) {
    let k
    try {
      const p = new URL(u)
      k = (p.hostname !== new URL(origin).hostname ? p.hostname : '') + pattern(p.pathname)
    } catch {
      continue
    }
    const g = groups.get(k) ?? { n: 0, examples: [] }
    g.n++
    if (g.examples.length < 3) g.examples.push(u)
    groups.set(k, g)
  }
  const rows = [...groups].sort((a, b) => b[1].n - a[1].n)
  console.log(`${urls.length} pages from ${seen.size} sitemap file(s), ${groups.size} patterns. One page per pattern shows its template; look at more only when they differ.`)
  for (const [k, g] of rows.slice(0, 150)) console.log(`${k}  ×${g.n}  e.g. ${g.examples[0]}`)
  if (out) writeFileSync(resolve(out), JSON.stringify(Object.fromEntries(rows.map(([k, g]) => [k, g])), null, 2))
}
