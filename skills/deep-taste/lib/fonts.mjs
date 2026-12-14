// @ts-check
// Fonts a canvas uses: which are the platform's own (nothing to load or ship).
//
// System faces are installed with the OS, so `check` never calls them unloaded (bench Notion #9:
// SFMono-Regular) and nothing is downloaded for them.

// CSS generic families and keywords, then platform UI and core faces. Lowercase, quotes removed.
const SYSTEM = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'math', 'emoji', 'fangsong', 'system-ui',
  'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', 'inherit', 'initial', 'unset', 'revert',
  '-apple-system', 'blinkmacsystemfont', 'sf pro', 'sf pro text', 'sf pro display', 'sf pro rounded', 'sf mono',
  'sfmono-regular', 'sf compact', 'sf compact text', 'sf compact display', 'new york', '.applesystemuifont',
  'segoe ui', 'segoe ui variable', 'segoe ui variable text', 'segoe ui variable display', 'segoe ui variable small',
  'segoe ui semibold', 'segoe ui light', 'segoe ui emoji', 'segoe ui symbol', 'segoe ui historic',
  'helvetica', 'helvetica neue', 'arial', 'menlo', 'monaco', 'consolas', 'courier', 'courier new',
  'lucida grande', 'lucida console', 'lucida sans unicode', 'liberation sans', 'liberation serif', 'liberation mono',
  'dejavu sans', 'dejavu serif', 'dejavu sans mono', 'ubuntu', 'ubuntu mono', 'cantarell', 'oxygen', 'oxygen sans',
  'noto color emoji', 'apple color emoji', 'twemoji mozilla', 'android emoji', 'times', 'times new roman', 'georgia',
  'verdana', 'tahoma', 'trebuchet ms', 'geneva', 'droid sans', 'droid sans mono', 'pingfang sc', 'pingfang tc',
  'hiragino sans', 'hiragino kaku gothic pro', 'yu gothic', 'meiryo', 'microsoft yahei', 'malgun gothic',
])

/** A family name without quotes, lowercased. @param {string} f */
export const bare = (f) => f.trim().replace(/^["']|["']$/g, '').trim()

/** True for a generic family or a face the operating system ships. @param {string} family */
export const isSystemFont = (family) => SYSTEM.has(bare(family).toLowerCase())

/** The families of a font-family value, in order, quotes removed. @param {string} v */
export const stack = (v) => v.split(',').map(bare).filter(Boolean)
