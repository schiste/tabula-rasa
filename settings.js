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
  pinnedGuardianEnabled: false,
  activeWorkspace: "",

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
  "hibernateDomainWeights", "hibernateNotifyOnCycle",
  // Other small portable preferences
  "language", "theme", "viewMode", "groupByGroup", "groupByDomain",
  "domainBudgetDefault", "domainBudgets",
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
      if (chrome.storage.sync) {
        const syncPart = {};
        for (const [k, v] of Object.entries(partial)) {
          if (isSyncableKey(k)) syncPart[k] = v;
        }
        if (Object.keys(syncPart).length === 0) { resolve(); return; }
        chrome.storage.sync.set(syncPart, () => {
          if (chrome.runtime.lastError) {
            // Common: 8KB per-item or 100KB total quota exceeded for large
            // domain-weight maps. Local already saved successfully; this
            // only means cross-device sync won't propagate the change.
            console.warn("[settings] sync mirror failed:", chrome.runtime.lastError.message);
          }
          resolve();
        });
      } else {
        resolve();
      }
    });
  });
}

/**
 * Pull any sync-side changes into local. Called at startup and on
 * `chrome.storage.onChanged(sync)`. Last-write-wins by Chrome's own sync
 * resolution. Local is the read source of truth so this is a one-way
 * sync→local copy after each remote change.
 */
function pullSyncableSettingsToLocal() {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.sync) { resolve(); return; }
    const wanted = Array.from(SYNCABLE_SETTING_KEYS);
    chrome.storage.sync.get(wanted, (data) => {
      if (chrome.runtime.lastError) { resolve(); return; }
      const present = {};
      for (const [k, v] of Object.entries(data || {})) {
        if (v !== undefined) present[k] = v;
      }
      if (Object.keys(present).length === 0) { resolve(); return; }
      chrome.storage.local.set(present, () => resolve());
    });
  });
}

if (typeof window !== "undefined") {
  window.SUPPORTED_LOCALES = SUPPORTED_LOCALES;
  window.normalizeLocale = normalizeLocale;
  window.resolveLocale = resolveLocale;
  window.getDefaultLocale = getDefaultLocale;
}

if (typeof self !== "undefined") {
  self.SUPPORTED_LOCALES = SUPPORTED_LOCALES;
  self.normalizeLocale = normalizeLocale;
  self.resolveLocale = resolveLocale;
  self.getDefaultLocale = getDefaultLocale;
}
