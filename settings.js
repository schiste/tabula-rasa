const SETTINGS_DEFAULTS = {
  scope: "all",
  search: "",
  minTabs: 1,
  collapseSubdomains: false,
  viewMode: "group-domain",
  groupByGroup: true,
  groupByDomain: true,
  sortMode: "lastAccessAsc",
  groupSelection: [],
  filterPinned: "all",
  filterAgeDays: 0,
  duplicatesIncludePinned: false,
  duplicatesAutoCloseEnabled: false,
  duplicatesAutoCloseIncludePinned: false,
  duplicatesMatchMode: "ignoreTracking",
  focusExistingEnabled: false,
  focusExistingMatchMode: "ignoreTracking",
  focusExistingIncludePinned: false,
  snoozeDefaultHours: 24,
  oldTabsEnabled: false,
  oldTabsDays: 2,
  oldTabsGroupTitle: "Old tabs",
  oldTabsGroupColor: "grey",
  oldTabsCollapse: true,
  oldTabsDiscard: false,
  oldTabsIncludePinned: false,
  closeOldTabsEnabled: false,
  closeOldTabsDays: 7,
  closeOldTabsIncludePinned: false,
  closeOldTabsExcludeDomains: "",
  autoGroupEnabled: false,
  autoGroupRules: [],
  autoSortByDomainEnabled: false,
  analyticsEnabled: true,
  cleanupEnabled: false,
  cleanupDays: 14,
  cleanupIncludePinned: false,
  cleanupExcludeDomains: "",

  /* ── Feature toggles ── */
  featureKeyboardShortcuts: true,
  featureOmniboxSearch: true,
  featureDomainBudget: false,
  featureReadingQueue: true,
  readLaterCloseTab: false,
  featureClosedHistory: true,
  featureActivityLog: true,
  featurePinnedGuardian: false,
  featureRegexAutoGroup: true,
  featureHeatmap: true,
  featureSmartSuggestions: true,
  featureDiscardManager: true,
  featureDependencyGraph: false,
  featureWorkspaces: true,
  featureWindowProfiles: false,
  featurePredictivePreload: false,
  featureAiClustering: false,
  // Opt-in cross-device sync of non-identifying preferences via chrome.storage.sync.
  featureSettingsSync: false,

  /* ── AI master toggle ── */
  aiEnabled: false,
  featureAiNaming: false,
  featureAiSearch: false,
  featureAiSessionSummary: false,
  featureTabSummaries: false,
  featureLanguageDetection: false,

  /* ── Experiments ── */
  featureSplitView: false,
  featureSmartHibernate: false,
  // Three named thresholds (system memory used %) drive the mild→aggressive
  // ramp. Defaults are deliberately aggressive: discarding starts kicking in
  // at 60% used so we trim Chrome before the rest of the system feels pain.
  // Crosses are evaluated in order; the highest threshold the system is at
  // determines the level. Backwards-compat: `hibernateMemoryThreshold` is
  // read by older builds and now ignored when the three new keys are set.
  hibernateMemoryThresholdMedium: 60,
  hibernateMemoryThresholdHigh: 75,
  hibernateMemoryThresholdCritical: 90,
  hibernateMemoryThreshold: 60,
  hibernateMinAgeMinutes: 30,
  // Logarithmic age weight: contributes log2(ageHours+1)*weight to the
  // hibernation score. Default 15 = aggressive. Lower (e.g., 5) keeps
  // young tabs alive longer; higher accelerates old-tab eviction.
  hibernateAgeWeight: 15,
  // When true, discards are picked round-robin across windows so a
  // research window with many candidates doesn't starve a work window
  // and vice versa. Off → strict global score order.
  hibernatePerWindowStratify: true,
  // Adaptive count base: % of candidates to discard per cycle, multiplied
  // by 0.5/1/2 at medium/high/critical pressure. With 100 candidates and
  // critical pressure: ceil(100 × 10% × 2) = 20 (capped at 50).
  hibernateAdaptivePercent: 10,
  // Map of `hostname → score offset`. Negative keeps a domain alive longer
  // (e.g., `github.com: -50`); positive accelerates eviction (`hn.com: 30`).
  // Edited via the settings UI as one entry per line: `domain.com offset`.
  hibernateDomainWeights: {},
  // When true, fire a `chrome.notifications` toast each time a high or
  // critical-pressure cycle actually frees tabs. Off by default — closes
  // the silence-by-default vs. opt-in-feedback debate in favour of the
  // user's stated preference.
  hibernateNotifyOnCycle: false,
  preloadMinConfidence: 5,
  preloadMaxUrls: 3,

  /* ── Feature-specific settings ── */
  domainBudgets: {},
  domainBudgetDefault: 0,

  /* ── Appearance ── */
  theme: "system",
  language: "en-US",
  achievementsDateStyle: "relative",
  achievementsDateFormat: "locale",
  achievementsDateClock: "24h"
};

const SUPPORTED_LOCALES = [
  { code: "en-US", base: "en" },
  { code: "fr-FR", base: "fr" },
  { code: "ar-SA", base: "ar" }
];

function normalizeLocale(locale) {
  if (!locale || typeof locale !== "string") return "";
  const cleaned = locale.replace(/_/g, "-");
  const parts = cleaned.split("-").filter(Boolean);
  if (!parts.length) return "";
  const language = parts[0].toLowerCase();
  if (parts.length === 1) return language;
  const region = parts[1].toUpperCase();
  return `${language}-${region}`;
}

function resolveLocale(locale) {
  const normalized = normalizeLocale(locale);
  if (!normalized) return SUPPORTED_LOCALES[0].code;
  for (const entry of SUPPORTED_LOCALES) {
    if (normalized === entry.code) return entry.code;
    if (normalized === entry.base) return entry.code;
    if (normalized.startsWith(`${entry.base}-`)) return entry.code;
  }
  return SUPPORTED_LOCALES[0].code;
}

function getDefaultLocale() {
  if (typeof navigator === "undefined") return SUPPORTED_LOCALES[0].code;
  const nav = normalizeLocale(navigator.language || "");
  return resolveLocale(nav || SUPPORTED_LOCALES[0].code);
}

function loadSettings() {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.local) {
      resolve({ ...SETTINGS_DEFAULTS, language: getDefaultLocale() });
      return;
    }
    chrome.storage.local.get(SETTINGS_DEFAULTS, (data) => {
      chrome.storage.local.get(["language"], (langData) => {
        const hasStoredLanguage = Object.prototype.hasOwnProperty.call(langData, "language");
        let language = data.language;
        if (!hasStoredLanguage || !language) {
          language = getDefaultLocale();
          chrome.storage.local.set({ language });
        } else {
          const resolved = resolveLocale(language);
          if (resolved !== language) {
            language = resolved;
            chrome.storage.local.set({ language });
          }
        }
        resolve({ ...SETTINGS_DEFAULTS, ...data, language });
      });
    });
  });
}

/**
 * Whitelist of setting keys that get mirrored into `chrome.storage.sync` so
 * they roam across the user's signed-in Chrome profiles. Choice rules:
 *   - Small (<1 KB serialised): sync's per-item quota is 8 KB
 *   - Portable: makes sense on every device (e.g. thresholds, weights,
 *     feature toggles, language); excludes per-device state
 *   - User-tuned, not recorded: configuration the user changed deliberately,
 *     not telemetry/history/log data which would balloon the sync quota
 * Domain-identifying maps (`domainBudgets`, `hibernateDomainWeights`) hold
 * user-entered hostnames and are deliberately NOT synced. Sync is opt-in via
 * `featureSettingsSync` (default off).
 * `language` is intentionally synced too — switching browsers shouldn't
 * change UI language. Anything not in this list stays local-only.
 */
const SYNCABLE_SETTING_KEYS = new Set([
  // Feature toggles
  "featureSmartHibernate", "featureKeyboardShortcuts", "featureOmniboxSearch",
  "featureDomainBudget", "featureReadingQueue", "featureClosedHistory",
  "featureActivityLog", "featurePinnedGuardian", "featureRegexAutoGroup",
  "featureHeatmap", "featureSmartSuggestions", "featureSplitView",
  "featurePredictivePreload", "featureLanguageDetection",
  "aiEnabled", "featureAiNaming", "featureAiSearch", "featureAiSessionSummary",
  "featureAiClustering", "featureTabSummaries",
  // Hibernation tuning
  "hibernateMemoryThreshold", "hibernateMemoryThresholdMedium",
  "hibernateMemoryThresholdHigh", "hibernateMemoryThresholdCritical",
  "hibernateMinAgeMinutes", "hibernateAgeWeight",
  "hibernatePerWindowStratify", "hibernateAdaptivePercent",
  "hibernateNotifyOnCycle",
  // Other small portable preferences
  "language", "theme", "viewMode", "groupByGroup", "groupByDomain",
  "domainBudgetDefault",
  "preloadMinConfidence", "preloadMaxUrls",
  "duplicatesMatchMode"
]);

function isSyncableKey(key) {
  return SYNCABLE_SETTING_KEYS.has(key);
}

/**
 * Saves a partial settings object to local. Keys present in
 * `SYNCABLE_SETTING_KEYS` are also written to sync, best-effort: a sync
 * failure (quota / network / signed-out) is logged but doesn't fail the
 * save — local storage remains the source of truth.
 *
 * Reads still come from local (see `loadSettings`); sync is the *write*
 * mirror that propagates cross-device. On `storage.onChanged` for sync
 * keys (wired separately), we copy the new value back into local so the
 * other devices' edits become visible.
 */
function saveSettings(partial) {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.local) {
      resolve();
      return;
    }
    chrome.storage.local.set(partial, () => {
      if (!chrome.storage.sync) { resolve(); return; }
      const hasToggle = Object.prototype.hasOwnProperty.call(partial, "featureSettingsSync");
      const finish = (enabled) => {
        if (hasToggle && !enabled) {
          // User turned sync off: remove everything this extension wrote.
          clearSyncedSettings().then(resolve);
          return;
        }
        if (!enabled) { resolve(); return; }
        let syncPart = {};
        if (hasToggle) {
          // Just enabled: if sync already holds values (another device set
          // it up), pull them into local rather than overwriting them with
          // this device's values. Seed from local only when sync is empty.
          readSyncedPresent((present) => {
            if (Object.keys(present).length > 0) {
              chrome.storage.local.set(present, () => resolve());
              return;
            }
            chrome.storage.local.get(Array.from(SYNCABLE_SETTING_KEYS), (all) => {
              syncPart = {};
              for (const [k, v] of Object.entries(all || {})) {
                if (isSyncableKey(k) && v !== undefined) syncPart[k] = v;
              }
              writeSyncPart(syncPart, resolve);
            });
          });
          return;
        }
        for (const [k, v] of Object.entries(partial)) {
          if (isSyncableKey(k)) syncPart[k] = v;
        }
        writeSyncPart(syncPart, resolve);
      };
      if (hasToggle) finish(partial.featureSettingsSync === true);
      else chrome.storage.local.get({ featureSettingsSync: false }, (d) => finish(d && d.featureSettingsSync === true));
    });
  });
}

function writeSyncPart(syncPart, done) {
  if (Object.keys(syncPart).length === 0) { done(); return; }
  chrome.storage.sync.set(syncPart, () => {
    if (chrome.runtime.lastError) {
      // Local already saved; only cross-device propagation failed (quota etc.).
      console.warn("[settings] sync mirror failed:", chrome.runtime.lastError.message);
    }
    done();
  });
}

function clearSyncedSettings() {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.sync) { resolve(); return; }
    // Also remove the previously-synced domain maps written by older builds.
    const keys = Array.from(SYNCABLE_SETTING_KEYS).concat(["domainBudgets", "hibernateDomainWeights"]);
    chrome.storage.sync.remove(keys, () => {
      if (chrome.runtime.lastError) console.warn("[settings] sync clear failed:", chrome.runtime.lastError.message);
      resolve();
    });
  });
}

/**
 * Pull sync-side changes into local. No-op unless the user opted in via
 * `featureSettingsSync`. Values are type-checked against SETTINGS_DEFAULTS.
 */
function pullSyncableSettingsToLocal() {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.sync || !chrome.storage.local) { resolve(); return; }
    chrome.storage.local.get({ featureSettingsSync: false }, (cfg) => {
      if (!cfg || cfg.featureSettingsSync !== true) { resolve(); return; }
      readSyncedPresent((present) => {
        if (Object.keys(present).length === 0) { resolve(); return; }
        chrome.storage.local.set(present, () => resolve());
      });
    });
  });
}

/**
 * Reads the syncable keys from chrome.storage.sync and passes the callback a
 * type-checked `{ key: value }` map (empty on error / when sync holds nothing).
 */
function readSyncedPresent(cb) {
  if (!chrome.storage || !chrome.storage.sync) { cb({}); return; }
  chrome.storage.sync.get(Array.from(SYNCABLE_SETTING_KEYS), (data) => {
    if (chrome.runtime.lastError) { cb({}); return; }
    const present = {};
    for (const [k, v] of Object.entries(data || {})) {
      if (v === undefined || !isSyncableKey(k)) continue;
      if (!settingValueMatchesType(k, v)) continue;
      present[k] = v;
    }
    cb(present);
  });
}

/**
 * One-time removal of legacy domain maps that older builds wrote to sync.
 * Guarded by a local flag; safe to call from the service worker or a page.
 */
function purgeLegacySyncKeys() {
  return new Promise((resolve) => {
    if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local || !chrome.storage.sync) { resolve(); return; }
    chrome.storage.local.get({ tabulaLegacySyncPurged: false }, (d) => {
      if (chrome.runtime.lastError || (d && d.tabulaLegacySyncPurged === true)) { resolve(); return; }
      chrome.storage.sync.remove(["domainBudgets", "hibernateDomainWeights"], () => {
        if (chrome.runtime.lastError) {
          console.warn("[settings] legacy sync purge failed:", chrome.runtime.lastError.message);
          resolve();
          return;
        }
        chrome.storage.local.set({ tabulaLegacySyncPurged: true }, () => resolve());
      });
    });
  });
}

/* ── Import/export validation ── */

const SETTINGS_DATA_KEYS = {
  // User-curated data: included in every export.
  curated: {
    sessions: "tabOrganizerSessions",
    snoozes: "tabulaSnoozes",
    readingQueue: "tabulaReadingQueue",
    workspaces: "tabulaWorkspaces",
    windowProfiles: "tabulaWindowProfiles",
    tags: "tabulaTags",
    notes: "tabulaNotes"
  },
  // History/telemetry: exported only when the user opts in.
  history: {
    closedHistory: "tabulaClosedHistory",
    activityLog: "tabulaActivityLog",
    analytics: "tabulaAnalytics",
    analyticsHistory: "tabulaAnalyticsHistory"
  }
};
const SETTINGS_CURATED_DATA_KEYS = Object.values(SETTINGS_DATA_KEYS.curated);
const SETTINGS_HISTORY_DATA_KEYS = Object.values(SETTINGS_DATA_KEYS.history);
const SETTINGS_ARRAY_DATA_KEYS = new Set([
  "tabOrganizerSessions", "tabulaSnoozes", "tabulaReadingQueue", "tabulaWorkspaces",
  "tabulaWindowProfiles", "tabulaClosedHistory", "tabulaActivityLog", "tabulaAnalyticsHistory"
]);
// Internal caches/derived state present in whole-storage exports. They are
// ignored on import without being reported as dropped.
const SETTINGS_INTERNAL_KEYS = new Set([
  "tabulaTabCache", "tabulaHeatmap", "tabulaAchievements", "tabulaAchievementsPending",
  "tabulaDependencyGraph", "tabulaPreloadPatterns", "tabulaHibernateLog",
  "tabulaSplitPairHistory", "tabulaVisitPatterns", "tabulaLegacySyncPurged"
]);
const SETTINGS_URL_CHECKED_KEYS = new Set([
  "tabOrganizerSessions", "tabulaSnoozes", "tabulaReadingQueue", "tabulaWorkspaces", "tabulaClosedHistory"
]);

function getExportKeys(includeHistory) {
  const keys = Object.keys(SETTINGS_DEFAULTS).concat(SETTINGS_CURATED_DATA_KEYS);
  return includeHistory ? keys.concat(SETTINGS_HISTORY_DATA_KEYS) : keys;
}

function isHttpUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch (_) {
    return false;
  }
}

function settingValueMatchesType(key, value) {
  if (!Object.prototype.hasOwnProperty.call(SETTINGS_DEFAULTS, key)) return false;
  const def = SETTINGS_DEFAULTS[key];
  if (Array.isArray(def)) return Array.isArray(value);
  if (def !== null && typeof def === "object") {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }
  if (typeof def === "number") return typeof value === "number" && Number.isFinite(value);
  return typeof value === typeof def;
}

const SETTINGS_URL_FIELDS = new Set(["url", "href", "pendingUrl", "pageUrl"]);
const SETTINGS_DANGEROUS_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:"]);

function isDangerousUrl(value) {
  if (typeof value !== "string" || value === "") return false;
  // Strip control chars/whitespace browsers ignore inside schemes.
  const compact = Array.from(value).filter((ch) => ch.charCodeAt(0) > 32).join("");
  const m = /^([a-z][a-z0-9+.-]*:)/i.exec(compact);
  return !!m && SETTINGS_DANGEROUS_SCHEMES.has(m[1].toLowerCase());
}

// True when no url/href/pendingUrl/pageUrl field nested inside `node` uses a
// dangerous scheme (javascript:, data:, file:, vbscript:, blob:). Other
// schemes (chrome:, about:, ...) are legitimate saved tabs.
function entryUrlsAreSafe(node, depth) {
  if (depth > 6 || node === null || typeof node !== "object") return true;
  if (Array.isArray(node)) return node.every((n) => entryUrlsAreSafe(n, depth + 1));
  for (const [k, v] of Object.entries(node)) {
    if (SETTINGS_URL_FIELDS.has(k)) {
      if (isDangerousUrl(v)) return false;
    } else if (v !== null && typeof v === "object" && !entryUrlsAreSafe(v, depth + 1)) {
      return false;
    }
  }
  return true;
}

// Containers (session/snooze/workspace) hold child tabs under `tabs` or
// `urls`; only offending children are dropped. Returns false if nothing is left.
function sanitizeEntry(entry, rejected) {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return false;
  const childKey = Array.isArray(entry.tabs) ? "tabs" : (Array.isArray(entry.urls) ? "urls" : null);
  if (!childKey) return entryUrlsAreSafe(entry, 0);
  const children = entry[childKey];
  const kept = children.filter((c) => (typeof c === "string" ? !isDangerousUrl(c) : entryUrlsAreSafe(c, 0)));
  rejected.entries += children.length - kept.length;
  if (kept.length === 0 && children.length > 0) return false;
  entry[childKey] = kept;
  return true;
}

function cloneJson(value) {
  try { return JSON.parse(JSON.stringify(value)); } catch (_) { return undefined; }
}

/**
 * Validate an import snapshot. Does not mutate input. Returns
 * `{ snapshot, rejected }` where `rejected` is
 * `{ keys: string[], entries: number }` (dropped keys / dropped array entries).
 */
function sanitizeImportSnapshot(obj) {
  const snapshot = {};
  const rejected = { keys: [], entries: 0 };
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return { snapshot, rejected };
  }
  const dataKeys = new Set(getExportKeys(true).filter((k) => !Object.prototype.hasOwnProperty.call(SETTINGS_DEFAULTS, k)));
  for (const key of Object.keys(obj)) {
    if (SETTINGS_INTERNAL_KEYS.has(key)) continue;
    if (key === "__proto__" || key === "constructor" || key === "prototype") { rejected.keys.push(key); continue; }
    const value = obj[key];
    if (Object.prototype.hasOwnProperty.call(SETTINGS_DEFAULTS, key)) {
      if (!settingValueMatchesType(key, value)) { rejected.keys.push(key); continue; }
      const copy = cloneJson(value);
      if (copy === undefined) { rejected.keys.push(key); continue; }
      snapshot[key] = copy;
    } else if (dataKeys.has(key)) {
      const isArr = SETTINGS_ARRAY_DATA_KEYS.has(key);
      const okType = isArr ? Array.isArray(value)
        : (value !== null && typeof value === "object" && !Array.isArray(value));
      if (!okType) { rejected.keys.push(key); continue; }
      const copy = cloneJson(value);
      if (copy === undefined) { rejected.keys.push(key); continue; }
      if (isArr && SETTINGS_URL_CHECKED_KEYS.has(key)) {
        const kept = [];
        for (const entry of copy) {
          if (sanitizeEntry(entry, rejected)) kept.push(entry);
          else rejected.entries += 1;
        }
        snapshot[key] = kept;
      } else {
        snapshot[key] = copy;
      }
    } else {
      rejected.keys.push(key);
    }
  }
  return { snapshot, rejected };
}

if (typeof window !== "undefined") {
  window.sanitizeImportSnapshot = sanitizeImportSnapshot;
  window.getExportKeys = getExportKeys;
  window.purgeLegacySyncKeys = purgeLegacySyncKeys;
  window.SUPPORTED_LOCALES = SUPPORTED_LOCALES;
  window.normalizeLocale = normalizeLocale;
  window.resolveLocale = resolveLocale;
  window.getDefaultLocale = getDefaultLocale;
}

if (typeof self !== "undefined") {
  self.sanitizeImportSnapshot = sanitizeImportSnapshot;
  self.getExportKeys = getExportKeys;
  self.purgeLegacySyncKeys = purgeLegacySyncKeys;
  self.SUPPORTED_LOCALES = SUPPORTED_LOCALES;
  self.normalizeLocale = normalizeLocale;
  self.resolveLocale = resolveLocale;
  self.getDefaultLocale = getDefaultLocale;
}
