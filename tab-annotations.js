/**
 * Per-tab annotations: tags + notes, keyed by *URL identity*, not by
 * Chrome's volatile `tab.id`. A tab gets the same id only as long as it
 * stays open in the current window; reopening the same page from history
 * yields a new id, which would lose annotations if we keyed by id.
 *
 * Storage shape (in `chrome.storage.local`):
 *   tabulaTags  : { [normalisedUrl]: string[] }  // unique, lowercase, sorted
 *   tabulaNotes : { [normalisedUrl]: string }    // single free-form note
 *
 * URL normalisation rules:
 *   - protocol kept (http/https/etc)
 *   - hostname lowercased
 *   - hash dropped — fragments are usually section anchors, and the user
 *     thinks of "the page", not "the page at #section"
 *   - search kept — `?id=42` and `?id=43` are different pages
 *   - trailing slash stripped from path-only roots ("/" is fine but
 *     "/foo/" → "/foo" so the chip list doesn't show duplicates from
 *     servers that 301 between the two)
 *
 * This file is policy-only — no `chrome.*` calls, no DOM. The
 * dashboard / background pass it strings + objects and consume the
 * returned strings + objects. Storage is performed by the caller using
 * the Chrome storage helpers already in `shared.js`.
 *
 * Triple-target export (browser / SW / Node) like `hibernate-policy.js`.
 */

const TAB_ANNOTATIONS_KEYS = Object.freeze({
  tags: "tabulaTags",
  notes: "tabulaNotes"
});

/**
 * Canonicalise a URL into the storage key. Returns "" for unparsable or
 * empty input — callers MUST treat empty as "skip; don't persist" rather
 * than as a real key (otherwise every malformed URL would collide on the
 * empty-string entry).
 */
function normaliseAnnotationKey(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  let u;
  try { u = new URL(rawUrl); } catch { return ""; }
  // chrome:// internal pages, about:blank, file:// etc. are legitimate
  // tab targets; we preserve all of them. The only thing we strip is the
  // fragment (see header comment).
  u.hash = "";
  // Lowercase host but NOT path — many sites are case-sensitive on path.
  u.hostname = u.hostname.toLowerCase();
  let s = u.toString();
  // Drop trailing slash after the path root, but keep the bare "/" of
  // homepage URLs so "https://example.com/" and "https://example.com"
  // both round-trip to the same canonical form.
  if (s.endsWith("/") && u.pathname !== "/" && u.pathname !== "") {
    s = s.slice(0, -1);
  }
  return s;
}

/**
 * Clean a single tag: trim, lowercase, collapse internal whitespace into
 * single spaces, cap at 32 chars. Returns "" for unusable tags so the
 * caller can filter them out.
 */
function sanitiseTag(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!cleaned) return "";
  return cleaned.slice(0, 32);
}

/**
 * Normalise a tag *array*: sanitise each, drop empties, dedupe, sort.
 * Sorted output gives stable storage and stable rendering — without it,
 * two saves of the same logical tag-set would hash differently and
 * thrash storage.
 */
function sanitiseTagList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  for (const raw of rawList) {
    const t = sanitiseTag(raw);
    if (t) seen.add(t);
  }
  return Array.from(seen).sort();
}

/**
 * Pure read of tags for a URL from a `tabulaTags` map. Returns a fresh
 * array (never the stored reference) so callers can safely mutate the
 * result without corrupting in-memory state.
 */
function getTagsFor(url, tagsMap) {
  const key = normaliseAnnotationKey(url);
  if (!key) return [];
  if (!tagsMap || typeof tagsMap !== "object") return [];
  const arr = tagsMap[key];
  return Array.isArray(arr) ? arr.slice() : [];
}

/**
 * Pure write: returns the *new* tags map with the URL's tag list
 * replaced. Empty/missing tag lists delete the entry entirely (so the
 * map doesn't accumulate empty-array tombstones for every page the user
 * ever briefly tagged then untagged).
 */
function setTagsFor(url, newTags, tagsMap) {
  const key = normaliseAnnotationKey(url);
  const next = Object.assign({}, tagsMap || {});
  if (!key) return next;
  const cleaned = sanitiseTagList(newTags);
  if (cleaned.length === 0) delete next[key];
  else next[key] = cleaned;
  return next;
}

function getNoteFor(url, notesMap) {
  const key = normaliseAnnotationKey(url);
  if (!key) return "";
  if (!notesMap || typeof notesMap !== "object") return "";
  const v = notesMap[key];
  return typeof v === "string" ? v : "";
}

function setNoteFor(url, note, notesMap) {
  const key = normaliseAnnotationKey(url);
  const next = Object.assign({}, notesMap || {});
  if (!key) return next;
  const trimmed = (typeof note === "string" ? note : "").trim();
  // Cap notes at 4 KB. chrome.storage.local has no per-item quota, but
  // the *whole* tabulaNotes object travels through the storage API on
  // each write — runaway notes would slow every save. 4 KB is plenty
  // for human-written annotations.
  const capped = trimmed.length > 4096 ? trimmed.slice(0, 4096) : trimmed;
  if (!capped) delete next[key];
  else next[key] = capped;
  return next;
}

/**
 * Build a sorted list of every tag currently in use, with usage counts.
 * Powers the toolbar tag-filter chip list. Returns
 * `[{ tag, count }, ...]` sorted by descending count then alphabetical
 * for stable display.
 */
function buildTagIndex(tagsMap) {
  const counts = new Map();
  if (!tagsMap || typeof tagsMap !== "object") return [];
  for (const arr of Object.values(tagsMap)) {
    if (!Array.isArray(arr)) continue;
    for (const t of arr) {
      counts.set(t, (counts.get(t) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/**
 * Does the tab match the active tag-filter set? OR semantics: any
 * overlap is a match. Empty filter set means "no filter applied"
 * (everything matches), which is the natural "filter cleared" state and
 * lets the dashboard avoid a dedicated null-check at every call site.
 */
function tabMatchesTagFilter(url, tagsMap, activeTags) {
  if (!Array.isArray(activeTags) || activeTags.length === 0) return true;
  const tags = getTagsFor(url, tagsMap);
  if (tags.length === 0) return false;
  const want = new Set(activeTags.map(sanitiseTag).filter(Boolean));
  for (const t of tags) if (want.has(t)) return true;
  return false;
}

/* ── Triple-target export ── */

/* eslint-disable no-undef */
const __TAB_ANNOTATIONS_API = {
  TAB_ANNOTATIONS_KEYS,
  normaliseAnnotationKey,
  sanitiseTag,
  sanitiseTagList,
  getTagsFor,
  setTagsFor,
  getNoteFor,
  setNoteFor,
  buildTagIndex,
  tabMatchesTagFilter
};
if (typeof window !== "undefined") Object.assign(window, __TAB_ANNOTATIONS_API);
if (typeof self !== "undefined") Object.assign(self, __TAB_ANNOTATIONS_API);
if (typeof module !== "undefined" && module.exports) {
  module.exports = __TAB_ANNOTATIONS_API;
}
/* eslint-enable no-undef */
