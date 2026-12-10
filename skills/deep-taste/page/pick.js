// @ts-check
// Runs in the page: the mean colour of the 3×3 pixels around each point. Called as (PICK)(img, [[x, y], …]).
(img, pts) => {
    const c = new OffscreenCanvas(img.width, img.height), ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0)
    const hex = (v) => '#' + v.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')
    return pts.map(([x, y]) => {
      const d = ctx.getImageData(Math.max(0, x - 1), Math.max(0, y - 1), 3, 3).data, s = [0, 0, 0]
      for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2] }
      const n = d.length / 4, mean = s.map((v) => v / n)
      return x + ',' + y + '  ' + hex(mean) + '  (rgb ' + mean.map(Math.round).join(' ') + ')'
    })
}
