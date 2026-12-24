// @ts-check
// loop 5 U6, U7: runs in a world of its own. pictures: base64 JPEGs of one page, in time order. draw: joins them into one strip, each
// with its time; else tells how much of the picture changes from one to the next (share of points, 0–1) and against the first.
async (/** @type {string[]} */ pictures, /** @type {string[]} */ labels, /** @type {boolean} */ draw) => {
  const maps = await Promise.all(pictures.map((p) => createImageBitmap(new Blob([Uint8Array.from(atob(p), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }))))
  if (!maps.length) return null
  const w = maps[0].width, h = maps[0].height
  if (!draw) {
    const W = 96, H = Math.max(1, Math.round((96 * h) / w))
    const px = maps.map((m) => { const x = /** @type {any} */ (new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })); x.drawImage(m, 0, 0, W, H); return x.getImageData(0, 0, W, H).data })
    const share = (/** @type {any} */ a, /** @type {any} */ b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return Math.round((n / (a.length / 4)) * 1000) / 1000 }
    return { next: px.slice(1).map((p, i) => share(px[i], p)), first: px.slice(1).map((p) => share(px[0], p)) }
  }
  const per = Math.min(4, maps.length), rows = Math.ceil(maps.length / per), gap = 8, bar = 26
  const c = new OffscreenCanvas(per * (w + gap) + gap, rows * (h + bar + gap) + gap), x = /** @type {any} */ (c.getContext('2d'))
  x.fillStyle = '#777'; x.fillRect(0, 0, c.width, c.height)
  maps.forEach((m, i) => {
    const X = gap + (i % per) * (w + gap), Y = gap + Math.floor(i / per) * (h + bar + gap)
    x.fillStyle = '#111'; x.fillRect(X, Y, w, bar); x.fillStyle = '#fff'; x.font = '600 15px sans-serif'; x.textBaseline = 'middle'; x.fillText(labels[i] ?? '', X + 8, Y + bar / 2)
    x.drawImage(m, X, Y + bar)
  })
  const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())
  let s = ''
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768))
  return btoa(s)
}
