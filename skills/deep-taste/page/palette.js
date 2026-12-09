// @ts-check
// Runs in the page: the palette of a decoded image, with each colour's share. Called as (PALETTE)(img).
(img) => {
      const s = Math.min(1, 220 / Math.max(img.width, img.height))
      const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s))
      const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h)
      const px = x.getImageData(0, 0, w, h).data, pts = []
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) pts.push([px[i], px[i + 1], px[i + 2]])
      // linear-ish k-means in sRGB, seeded by luminance quantiles: stable from run to run
      const lum = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]
      const sorted = [...pts].sort((a, b) => lum(a) - lum(b)), K = 10
      let cs = Array.from({ length: K }, (_, i) => [...sorted[Math.floor((i + 0.5) / K * sorted.length)]])
      let lab = new Uint8Array(pts.length)
      for (let it = 0; it < 14; it++) {
        const sum = cs.map(() => [0, 0, 0, 0])
        pts.forEach((p, i) => { let b = 0, bd = Infinity; cs.forEach((c, k) => { const d = (p[0]-c[0])**2 + (p[1]-c[1])**2 + (p[2]-c[2])**2; if (d < bd) { bd = d; b = k } }); lab[i] = b; const s = sum[b]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++ })
        cs = cs.map((c, k) => sum[k][3] ? [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]] : c)
      }
      const counts = cs.map(() => 0); lab.forEach((k) => counts[k]++)
      const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
      // merge near-duplicates
      const out = []
      cs.map((c, k) => ({ c, n: counts[k] })).sort((a, b) => b.n - a.n).forEach((e) => {
        const m = out.find((o) => Math.hypot(o.c[0]-e.c[0], o.c[1]-e.c[1], o.c[2]-e.c[2]) < 18)
        if (m) m.n += e.n; else if (e.n) out.push(e)
      })
      const sat = (c) => { const mx = Math.max(...c), mn = Math.min(...c); return mx ? (mx - mn) / mx : 0 }
      const total = pts.length || 1
      return { size: [img.width, img.height], palette: out.map((e) => ({ hex: hex(e.c), share: Math.round(e.n / total * 1000) / 10, lum: Math.round(lum(e.c) / 2.55), sat: Math.round(sat(e.c) * 100) })),
        light: Math.round(pts.filter((p) => lum(p) > 160).length / total * 100), dark: Math.round(pts.filter((p) => lum(p) < 60).length / total * 100) }
}
