// Writes the hand-made run folder test/merge.test.mjs merges: 3 light snaps and 2 dark ones (A-05),
// with elements.json files where a sidebar footer is on 4 of the 5 snaps (A-08).
// Run again only to change the fixture: node test/fixtures/run-merge/make.mjs
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const here = new URL('.', import.meta.url).pathname
rmSync(join(here, 'snaps'), { recursive: true, force: true })
const rows = (vals) => vals.map(([value, weight, sample]) => ({ value, weight, ...(sample ? { sample } : {}) }))
const type = rows([['Inter · 14px/1.43 · 400 · ls 0 · span', 900, 'Assigned to you'], ['Inter · 20px/1.40 · 600 · h1', 40, 'Inbox']]).map((r) => ({ ...r, stack: 'Inter, system-ui, sans-serif' }))
const light = { ink: rows([['#1f2328', 900], ['#59636e', 300]]), fill: rows([['#ffffff', 1200], ['#f6f8fa', 300]]), lines: rows([['1px #d1d9e0', 40]]), shadow: [], vars: ['--bg: #ffffff', '--fg: #1f2328'], icons: { styles: [{ value: '16px stroke 1.5 #59636e', weight: 12 }], sets: { lucide: 12 } } }
const tints = Array.from({ length: 20 }, (_, i) => [`#${(0x101820 + i * 0x010203).toString(16)} @15%`, 20 - i])
const dark = { ink: rows([['#f0f6fc', 900], ['#9198a1', 300]]), fill: rows([['#0d1117', 1200], ['#161b22', 300], ...tints]), lines: rows([['1px #3d444d', 40]]), shadow: rows([['rgba(1, 4, 9, 0.8) 0px 8px 24px 0px', 2, 'div']]), vars: ['--bg: #ffffff', '--bg: #0d1117  [@media (prefers-color-scheme: dark)]'], icons: { styles: [{ value: '16px stroke 1.5 #9198a1', weight: 12 }], sets: { lucide: 12 } } }
const el = (kind, role, label, box) => ({ role, kind, label, box, font: { size: 14, weight: 400, lineHeight: 20, family: 'Inter', stack: 'Inter, system-ui, sans-serif' }, padding: [8, 12, 8, 12], radius: '6px', border: null, fill: null, ink: '#1f2328', shadow: null })
const sidebar = el('aside', 'complementary', 'Sidebar', [0, 0, 240, 900])
const main = el('main', 'main', '', [240, 0, 1200, 900])
const inbox = (n) => el('link', 'link', `Inbox ${n}`, [8, 64, 224, 32])
const footer = el('button', 'button', 'Settings and help', [8, 852, 224, 40])
const banner = el('link', 'link', 'Upgrade your plan', [256, 8, 400, 40])
const snaps = [
  ['01-inbox', 'inbox', null, light, [sidebar, main, inbox(3), footer]],
  ['02-board', 'board', null, { ...light, fill: rows([['#ffffff', 1200], ['#f6f8fa', 300], ['#ddf4ff', 80]]) }, [sidebar, main, inbox(3), footer]],
  ['03-settings', 'settings', null, light, [sidebar, main, inbox(12), footer, banner]],
  ['04-inbox-dark', 'inbox · dark', 'dark', dark, [sidebar, main, inbox(3), footer, banner]],
  ['05-board-dark', 'board · dark', 'dark', { ...dark, fill: dark.fill.slice(0, 2) }, [sidebar, main, inbox(4), banner]],
]
for (const [i, [dir, name, theme, t, elements]] of snaps.entries()) {
  const d = join(here, 'snaps', dir)
  mkdirSync(d, { recursive: true })
  const digest = {
    title: `Fixture app · ${name}`, url: `https://app.example/${name.split(' ')[0]}`, viewport: 1440, height: 900, colorScheme: 'normal',
    page: { background: t.fill[0].value, textChars: 1200 }, fontsLoaded: ['Inter 400', 'Inter 600'], fontFaces: [],
    type, ink: t.ink, fill: t.fill, lines: t.lines, radius: rows([['6px', 30, 'button']]), shadow: t.shadow, gradients: [], filters: [], spacing: rows([['8px', 50]]), maxWidths: [], transitions: rows([['background-color 0.08s ease', 10]]), animations: [],
    keyframes: [], unusedKeyframes: [], vars: t.vars, drawn: 0, media: { img: 0, svg: 12, video: 0, canvas: 0 }, icons: t.icons,
    snap: { name, index: i + 1, theme, themeApplied: theme, still: false, open: [], note: null },
  }
  writeFileSync(join(d, 'digest.json'), JSON.stringify(digest, null, 2))
  writeFileSync(join(d, 'elements.json'), JSON.stringify(elements, null, 2))
}
console.log('run-merge: 5 snaps')
