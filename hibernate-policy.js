/**
 * Pure hibernation-policy functions.
 *
 * Extracted from `background.js` so the decision logic is unit-testable
 * without a Chrome service-worker context. The orchestration (querying
 * `chrome.tabs`, calling `chrome.tabs.discard`, reading
 * `chrome.system.memory`, writing to `chrome.storage.local`) stays in
 * `background.js`; this file is policy only — given inputs, returns
 * decisions.
 *
 * Exports follow the same triple-target pattern as `feature-registry.js`
 * (browser via `window`, service worker via `self`, Node via
 * `module.exports`) so the same file works from `tests.html`,
 * `background.js` (via `importScripts`), and any future Node test runner.
 */

const HIBERNATE_DEFAULTS = Object.freeze({
  ageWeight: 15,
  thresholdMedium: 60,
  thresholdHigh: 75,
  thresholdCritical: 90,
  adaptivePercent: 10,
  // Per-level baselines and caps (not exposed in settings, intentional —
  // these are the edges of the curve, not the curve's shape).
  baseCount: { critical: 10, high: 5, medium: 2 },
  capCount: { critical: 50, high: 25, medium: 10 },
  levelMultiplier: { critical: 2, high: 1, medium: 0.5 }
});

/**
 * Look up a per-domain score offset, with parent-domain fallback.
 *   `weights = { "github.com": -50 }`
 *   tab.url = "https://gist.github.com/foo" → returns -50 (parent match).
 * Returns 0 if no match (caller adds 0 → no-op).
 */
/**
 * Normalise a weight entry to its numeric score offset. Stored shape is
 * either `number` (offset only) or `{ offset, ttlHours }` (offset + TTL).
 * The TTL is consumed by the auto-close pass, not the scoring pass — so
 * here we only care about the offset.
 */
function normaliseWeightToOffset(value) {
  if (typeof value === "number") return value;
  if (value && typeof value === "object" && Number.isFinite(value.offset)) return value.offset;
  return null;
}

function lookupDomainWeight(tab, weights) {
  if (!weights || typeof weights !== "object") return 0;
  const url = tab && (tab.url || tab.pendingUrl);
  if (!url) return 0;
  // Only http/https URLs have meaningful "domains" for our purposes.
  // `chrome://settings`'s parsed `hostname` is the string `"settings"`,
  // which would silently collide with a user-defined weight for any
  // single-word "domain" — surprising behaviour we don't want.
  if (!/^https?:/i.test(url)) return 0;
  let host = "";
  try { host = new URL(url).hostname; } catch { return 0; }
  if (!host) return 0;
  const exact = normaliseWeightToOffset(weights[host]);
  if (exact !== null) return exact;
  const parts = host.split(".");
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join(".");
    const inherited = normaliseWeightToOffset(weights[parent]);
    if (inherited !== null) return inherited;
  }
  return 0;
}

/**
 * Look up the per-domain auto-close TTL (in hours), if any. Same
 * subdomain-fallback rule as `lookupDomainWeight`. Returns `null` if no
 * TTL is set for any matching host. Consumed by `runCloseOldTabs` (or a
 * dedicated pass in `background.js`) to decide when a tab from this
 * domain has been idle long enough to close, not just hibernate.
 */
function lookupDomainTtlHours(tab, weights) {
  if (!weights || typeof weights !== "object") return null;
  const url = tab && (tab.url || tab.pendingUrl);
  if (!url || !/^https?:/i.test(url)) return null;
  let host = "";
  try { host = new URL(url).hostname; } catch { return null; }
  if (!host) return null;
  const get = (key) => {
    const v = weights[key];
    if (v && typeof v === "object" && Number.isFinite(v.ttlHours) && v.ttlHours > 0) return v.ttlHours;
    return null;
  };
  const exact = get(host);
  if (exact !== null) return exact;
  const parts = host.split(".");
  for (let i = 1; i < parts.length - 1; i++) {
    const inherited = get(parts.slice(i).join("."));
    if (inherited !== null) return inherited;
  }
  return null;
}

/**
 * Compute the hibernation score for a tab. Higher = more eligible to
 * discard. Active/pinned/audible/already-discarded tabs get a -100
 * "hard floor" so domain offsets and age can't override them.
 *
 * @param {{lastAccessed?:number, active?:boolean, pinned?:boolean, audible?:boolean, discarded?:boolean, status?:string, groupId?:number, url?:string, pendingUrl?:string}} tab
 * @param {{ageWeight?:number, domainWeights?:object, now?:number}} opts
 */
function hibernationScore(tab, opts = {}) {
  if (!tab) return 0;
  const now = opts.now || Date.now();
  const ageHours = Math.max((now - (tab.lastAccessed || 0)) / 3600000, 0);
  const ageWeight = opts.ageWeight ?? HIBERNATE_DEFAULTS.ageWeight;
  let score = Math.log2(ageHours + 1) * ageWeight;
  score += lookupDomainWeight(tab, opts.domainWeights);
  if (tab.groupId !== undefined && tab.groupId !== -1) score += 5;
  if (tab.active) score -= 100;
  if (tab.pinned) score -= 100;
  if (tab.audible) score -= 100;
  if (tab.discarded || tab.status === "unloaded") score -= 100;
  return score;
}

/**
 * Map a system-memory used-ratio (0..1) to a discrete pressure level.
 * Returns one of: "critical" | "high" | "medium" | "low".
 *
 * @param {number} usedRatio   1 - (availableCapacity / capacity)
 * @param {{medium?:number, high?:number, critical?:number}} thresholdsPercent  thresholds in percent (60/75/90 default)
 */
function determinePressureLevel(usedRatio, thresholdsPercent = {}) {
  const med = (thresholdsPercent.medium ?? HIBERNATE_DEFAULTS.thresholdMedium) / 100;
  const high = (thresholdsPercent.high ?? HIBERNATE_DEFAULTS.thresholdHigh) / 100;
  const crit = (thresholdsPercent.critical ?? HIBERNATE_DEFAULTS.thresholdCritical) / 100;
  if (usedRatio > crit) return "critical";
  if (usedRatio > high) return "high";
  if (usedRatio > med) return "medium";
  return "low";
}

/**
 * How many tabs to discard this cycle, given level and candidate
 * population. Adaptive formula: `ceil(candidates × pct × multiplier)`,
 * floored at the per-level baseline (so small candidate sets still see
 * action) and capped at the per-level ceiling (so pathological pressure
 * doesn't kill 200 tabs in one tick).
 *
 * @param {"critical"|"high"|"medium"|"low"} level
 * @param {number} candidatesCount
 * @param {{adaptivePercent?:number}} opts
 * @returns {number}
 */
function computeDiscardCount(level, candidatesCount, opts = {}) {
  if (level === "low") return 0;
  const base = HIBERNATE_DEFAULTS.baseCount[level] ?? 0;
  const cap = HIBERNATE_DEFAULTS.capCount[level] ?? Number.MAX_SAFE_INTEGER;
  const pctBase = (opts.adaptivePercent ?? HIBERNATE_DEFAULTS.adaptivePercent) / 100;
  const mult = HIBERNATE_DEFAULTS.levelMultiplier[level] ?? 1;
  const adaptive = Math.ceil(Math.max(0, candidatesCount) * pctBase * mult);
  return Math.min(cap, Math.max(base, adaptive));
}

/**
 * Pick discard candidates with optional per-window stratification (round-
 * robin across windows so a research-heavy window can't starve a work-
 * heavy one). Pure: takes a `scoreFn(tab)` instead of reading scores
 * itself, so callers can inject deterministic scores from tests.
 *
 * @param {Array} candidates
 * @param {number} totalCount
 * @param {(tab:any)=>number} scoreFn
 * @param {{stratify?:boolean}} opts
 * @returns {Array<{tab:any, score:number}>}
 */
function selectDiscardSet(candidates, totalCount, scoreFn, opts = {}) {
  if (!Array.isArray(candidates) || totalCount <= 0) return [];
  if (opts.stratify === false) {
    return candidates
      .map(tab => ({ tab, score: scoreFn(tab) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, totalCount);
  }
  const byWindow = new Map();
  for (const tab of candidates) {
    const w = (tab && tab.windowId !== undefined) ? tab.windowId : -1;
    if (!byWindow.has(w)) byWindow.set(w, []);
    byWindow.get(w).push({ tab, score: scoreFn(tab) });
  }
  for (const arr of byWindow.values()) arr.sort((a, b) => b.score - a.score);
  const out = [];
  let drained = false;
  while (out.length < totalCount && !drained) {
    drained = true;
    for (const arr of byWindow.values()) {
      if (!arr.length) continue;
      out.push(arr.shift());
      drained = false;
      if (out.length >= totalCount) break;
    }
  }
  return out;
}

/* ── Triple-target export (browser / service worker / Node) ── */

/* eslint-disable no-undef */
if (typeof window !== "undefined") {
  window.hibernationScore = hibernationScore;
  window.lookupDomainWeight = lookupDomainWeight;
  window.lookupDomainTtlHours = lookupDomainTtlHours;
  window.determinePressureLevel = determinePressureLevel;
  window.computeDiscardCount = computeDiscardCount;
  window.selectDiscardSet = selectDiscardSet;
  window.HIBERNATE_DEFAULTS = HIBERNATE_DEFAULTS;
}
if (typeof self !== "undefined") {
  self.hibernationScore = hibernationScore;
  self.lookupDomainWeight = lookupDomainWeight;
  self.lookupDomainTtlHours = lookupDomainTtlHours;
  self.determinePressureLevel = determinePressureLevel;
  self.computeDiscardCount = computeDiscardCount;
  self.selectDiscardSet = selectDiscardSet;
  self.HIBERNATE_DEFAULTS = HIBERNATE_DEFAULTS;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    hibernationScore,
    lookupDomainWeight,
    lookupDomainTtlHours,
    determinePressureLevel,
    computeDiscardCount,
    selectDiscardSet,
    HIBERNATE_DEFAULTS
  };
}
/* eslint-enable no-undef */
