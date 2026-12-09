// Types for skills/deep-taste/page/*.js. Not shipped: the page scripts must stay byte-identical to
// what the unmodified skill ran (test/split.test.mjs), so their loose DOM use is declared here
// instead of cast inline.

// Elements reached through querySelector are used as the HTML elements they are.
interface Element {
  readonly dataset: DOMStringMap
  readonly style: CSSStyleDeclaration
  click(): void
  value?: string
  content?: string
}

// page/grid.js is prepended to crop.js and gridimage.js in the same evaluated script.
declare function grid(ctx: OffscreenCanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, k: number, step: number): void
declare function toUrl(c: OffscreenCanvas): Promise<string>
