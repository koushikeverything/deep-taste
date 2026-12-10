// @ts-check
// Runs in the page, after grid.js: the whole image with a labelled pixel grid. Called as (GRIDIMAGE)(img).
async (img) => {
    const k = Math.min(1, 2400 / img.width), step = img.width > 1800 ? 100 : img.width > 700 ? 50 : 20
    const c = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k)), ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0, c.width, c.height); grid(ctx, 0, 0, img.width, img.height, k, step)
    return { url: await toUrl(c), w: img.width, h: img.height, step, k }
}
