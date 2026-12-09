// @ts-check
// Runs in the page: helpers prepended to the image scripts (not an expression on its own).
// grid() draws lines in source pixels, labelled at the edges; toUrl() turns a canvas into a data URL.
  const grid = (ctx, sx, sy, sw, sh, k, step) => {
    ctx.save(); ctx.lineWidth = 1; ctx.font = '11px ui-monospace, Menlo, monospace'; ctx.textBaseline = 'top'
    const x0 = Math.ceil(sx / step) * step, y0 = Math.ceil(sy / step) * step
    for (let v = x0; v <= sx + sw; v += step) { const p = Math.round((v - sx) * k) + 0.5; ctx.strokeStyle = v % (step * 5) ? 'rgba(255,0,170,.35)' : 'rgba(255,0,170,.75)'; ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, sh * k); ctx.stroke()
      const t = String(v), w = ctx.measureText(t).width; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(p + 2, 2, w + 4, 13); ctx.fillStyle = '#c0007f'; ctx.fillText(t, p + 4, 3) }
    for (let v = y0; v <= sy + sh; v += step) { const p = Math.round((v - sy) * k) + 0.5; ctx.strokeStyle = v % (step * 5) ? 'rgba(255,0,170,.35)' : 'rgba(255,0,170,.75)'; ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(sw * k, p); ctx.stroke()
      const t = String(v), w = ctx.measureText(t).width; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(2, p + 2, w + 4, 13); ctx.fillStyle = '#c0007f'; ctx.fillText(t, 4, p + 3) }
    ctx.restore()
  }
  const toUrl = async (c) => { const b = await c.convertToBlob({ type: 'image/png' }); return await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b) }) }
