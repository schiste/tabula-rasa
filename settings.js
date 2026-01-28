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
  hibernateMemoryThreshold: 80,
  hibernateMinAgeMinutes: 30,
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

function saveSettings(partial) {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.local) {
      resolve();
      return;
    }
    chrome.storage.local.set(partial, () => resolve());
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
