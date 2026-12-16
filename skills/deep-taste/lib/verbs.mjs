// @ts-check
// U15b P3-5: one list of write verbs for the whole walk guard. page/controls.js (a control's label:
// lib/page.mjs inlines WRITE_SOURCE into it) and lib/urlguard.mjs (a URL's words) both read it.
// In a label a verb matches with simple inflections: -ed, -ion and -al (delete → deleted, deletion;
// approve → approval; copy → copied); in a URL only the base form does. A phrase matches with any spacing; in a URL two neighbouring words are read
// together, so "signout", "logout", "optout" and "checkout" are listed as one word too.

export const WRITE_WORDS = [
  // S14 strong verbs
  'delete', 'remove', 'destroy', 'erase', 'discard', 'send', 'post', 'publish', 'invite', 'pay', 'buy', 'purchase', 'order', 'checkout', 'check out',
  'subscribe', 'unsubscribe', 'archive', 'unarchive', 'submit', 'transfer', 'deploy', 'release', 'merge', 'revoke', 'leave', 'sign out', 'signout', 'log out', 'logout', 'logoff',
  'approve', 'reject', 'decline', 'confirm', 'reset', 'restore', 'rotate', 'regenerate', 'disconnect', 'deactivate', 'cancel', 'upgrade', 'downgrade',
  // one-click writes
  'new', 'create', 'add', 'duplicate', 'star', 'unstar', 'pin', 'unpin', 'follow', 'unfollow', 'like', 'unlike', 'watch', 'unwatch',
  'mark', 'assign', 'unassign', 'favorite', 'favourite', 'unfavorite', 'unfavourite', 'vote', 'upvote', 'downvote', 'react',
  // pass 4 verb gaps
  'authorize', 'authorise', 'oauth', 'grant', 'allow', 'enable', 'disable', 'block', 'unblock', 'accept', 'join', 'trash', 'mute', 'unmute',
  'run', 'trigger', 'execute', 'install', 'uninstall', 'close', 'reopen', 'resolve', 'lock', 'unlock', 'hide', 'report',
  'set', 'change', 'connect', 'generate', 'convert', 'copy', 'clone', 'fork', 'rename', 'move', 'edit', 'update', 'save', 'apply', 'import', 'upload',
  // U15b P3-5
  'share', 'dismiss', 'verify', 'opt out', 'optout', 'done', 'snooze', 'read',
]

/** One word or phrase as a regex source, its last word inflected. @param {string} w */
const inflect = (w) => {
  const parts = w.split(' ')
  const last = /** @type {string} */ (parts.pop())
  const f = /e$/.test(last) ? `${last.slice(0, -1)}(?:e|ed|ion|al)` : /[^aeiou]y$/.test(last) ? `${last.slice(0, -1)}(?:y|ied)` : `${last}(?:ed|ion|al)?`
  return [...parts, f].join('\\s+')
}
/** The alternation, longest first, for a regex body. */
export const WRITE_SOURCE = [...new Set(WRITE_WORDS)].sort((a, b) => b.length - a.length).map(inflect).join('|')
/** 1.2.1 U3: base forms only, longest first, phrases with any spacing: a link label that starts with a command. */
export const BASE_SOURCE = [...new Set(WRITE_WORDS)].sort((a, b) => b.length - a.length).map((w) => w.split(' ').join('\\s+')).join('|')
/** A label (or text) that says it writes. */
export const WRITE_WORD = new RegExp(`\\b(?:${WRITE_SOURCE})\\b`, 'i')
/**
 * One URL word (lowercase letters) that says it writes: base forms only. In a URL a past participle
 * names a state to filter by (?state=closed, ?status=archived, /resolved), not an action.
 */
export const WRITE_PATH = new RegExp(`^(?:${[...new Set(WRITE_WORDS)].filter((w) => !w.includes(' ')).join('|')})$`, 'i')
