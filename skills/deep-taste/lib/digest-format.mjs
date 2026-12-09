// @ts-check
// The digest as Markdown. Self-contained on purpose: pane-probes.src.mjs inlines this function's source into a page.

/** @param {any} d a digest from page/digest.js @returns {string} */
export function digestMarkdown(d) {
  const list = (title, rows, f = (r) => `${r.value}  ×${r.weight}`) => (rows?.length ? `\n## ${title}\n` + rows.map((r) => '- ' + f(r)).join('\n') + '\n' : '')
  return [
    `# ${d.title}\n${d.url}\nviewport ${d.viewport}px · page ${d.height}px tall · background ${d.page.background} · color-scheme ${d.colorScheme}${d.themeColor ? ' · theme-color ' + d.themeColor : ''}`,
    `media: ${d.media.img} img, ${d.media.svg} svg, ${d.media.video} video, ${d.media.canvas} canvas` +
      (d.drawn >= 15 ? `\n⚠ ${d.drawn}% of the first screen is canvas, video or iframe: this digest cannot see inside it. Measure those parts from the screenshots (crop, pick) or from code.` : ''),
    list('Fonts loaded', d.fontsLoaded.map((v) => ({ value: v })), (r) => r.value),
    list('@font-face files', d.fontFaces.map((v) => ({ value: v })), (r) => r.value),
    list('Type (family · size/line-height · weight · tracking · tag), weighted by characters', d.type, (r) => `${r.value}  ×${r.weight}  "${r.sample}"`),
    list('Text colours, by characters', d.ink),
    list('Fills, by area', d.fill),
    list('Borders', d.lines),
    list('Radii', d.radius, (r) => `${r.value}  ×${r.weight}  (${r.sample})`),
    list('Shadows', d.shadow, (r) => `${r.value}  ×${r.weight}  (${r.sample})`),
    list('Gradients', d.gradients),
    list('Filters', d.filters),
    list('Spacing values', d.spacing),
    list('Max widths', d.maxWidths),
    list('Transitions', d.transitions),
    list('Animations', d.animations),
    list('Keyframes used on this page', d.keyframes.map((v) => ({ value: v })), (r) => r.value),
    d.unusedKeyframes?.length ? `\n## Keyframes in the CSS but on no element of this page\nNot evidence of motion here: build motion only from what is used above or seen in the shots.\n${d.unusedKeyframes.join(', ')}\n` : '',
    list('Root variables', d.vars.map((v) => ({ value: v })), (r) => r.value),
  ].join('\n')
}
