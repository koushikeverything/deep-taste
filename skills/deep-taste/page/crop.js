// @ts-check
// Runs in the page, after grid.js: a region enlarged nearest-neighbour, grid in source pixels. Called as (CROP)(img, x, y, w, h, zoom).
async (img, x, y, w, h, zoom) => {
    const z = Math.max(1, Math.min(zoom, 2400 / w, 2400 / h))
    const c = new OffscreenCanvas(Math.round(w * z), Math.round(h * z)), ctx = c.getContext('2d')
    ctx.imageSmoothingEnabled = false; ctx.drawImage(img, x, y, w, h, 0, 0, c.width, c.height)
    const step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => s * z >= 36) || 200
    grid(ctx, x, y, w, h, z, step)
    return { url: await toUrl(c), step, z }
}
