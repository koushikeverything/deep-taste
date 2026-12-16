// @ts-check
// A tiny static fixture server for tests: 127.0.0.1 only, on a free port, no network beyond the
// machine. It serves files from one folder (test/fixtures by default, or a subfolder of it) and
// optional routes:
//   - a route whose value is a function is called per request and returns { status?, type?, body };
//   - any other value is served as JSON.
// Routes are read on every request, so a test can change `server.routes` (or what a route function
// returns) while Chrome is on the page, for example to stop serving a login wall.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { FIX } from './helpers.mjs'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }

/**
 * @typedef {{ status?: number, type?: string, body: string | Buffer, headers?: Record<string, string> }} Reply
 * @typedef {(req: import('node:http').IncomingMessage, url: URL) => Reply | Promise<Reply>} RouteFn
 * @typedef {Record<string, RouteFn | unknown>} Routes
 */

/**
 * @param {{ root?: string, routes?: Routes }} [opts] root: a folder, or a subfolder name of test/fixtures
 * @returns {Promise<{ url: string, routes: Routes, hits: string[], close: () => Promise<void> }>}
 */
export async function serve({ root = FIX, routes = {} } = {}) {
  const dir = resolve(FIX, root)
  /** @type {string[]} every path requested, in order */
  const hits = []
  const state = { routes }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    hits.push(url.pathname + url.search)
    /** @param {Reply} r */
    const send = (r) => {
      res.writeHead(r.status ?? 200, { 'content-type': r.type ?? 'text/html; charset=utf-8', 'cache-control': 'no-store', ...r.headers })
      res.end(r.body)
    }
    try {
      if (Object.hasOwn(state.routes, url.pathname)) {
        const v = state.routes[url.pathname]
        return send(typeof v === 'function' ? await v(req, url) : { type: 'application/json', body: JSON.stringify(v) })
      }
      const file = resolve(dir, '.' + decodeURIComponent(url.pathname).replace(/\/$/, '/index.html'))
      if (file !== dir && !file.startsWith(dir + sep)) return send({ status: 403, type: 'text/plain', body: 'outside the fixture folder' })
      send({ type: TYPES[extname(file)] ?? 'application/octet-stream', body: await readFile(file) })
    } catch {
      send({ status: 404, type: 'text/plain', body: 'not found' })
    }
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(undefined)))
  const addr = /** @type {import('node:net').AddressInfo} */ (server.address())
  return {
    url: `http://127.0.0.1:${addr.port}`,
    get routes() {
      return state.routes
    },
    set routes(r) {
      state.routes = r
    },
    hits,
    close: () =>
      new Promise((ok) => {
        server.closeAllConnections()
        server.close(() => ok(undefined))
      }),
  }
}

/** Reads a fixture file as text. @param {...string} parts path under test/fixtures */
export const fixture = (...parts) => readFile(join(FIX, ...parts), 'utf8')
