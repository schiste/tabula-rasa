/* Service worker — loads shared utilities then runs automation */
if (typeof importScripts === "function") {
  try {
    importScripts("shared.js", "settings.js", "i18n.js", "achievements-data.js", "hibernate-policy.js");
  } catch (e) {
    console.error("importScripts failed", e);
  }
}

const CLOSE_OLD_TABS_ALARM = "tabulaCloseOldTabs";
const OLD_TABS_ALARM = "tabulaOldTabs";
const SNOOZE_ALARM = "tabulaSnooze";
const ANALYTICS_ALARM = "tabulaAnalyticsSnapshot";
const HIBERNATE_ALARM = "tabulaHibernateCheck";

const SNOOZE_KEY = "tabulaSnoozes";
const ANALYTICS_KEY = "tabulaAnalytics";
const ANALYTICS_HISTORY_KEY = "tabulaAnalyticsHistory";
const READING_QUEUE_KEY = "tabulaReadingQueue";
const CLOSED_HISTORY_KEY = "tabulaClosedHistory";
const ACTIVITY_LOG_KEY = "tabulaActivityLog";
const DEPENDENCY_GRAPH_KEY = "tabulaDependencyGraph";
const WORKSPACES_KEY = "tabulaWorkspaces";
const WINDOW_PROFILES_KEY = "tabulaWindowProfiles";
const HEATMAP_KEY = "tabulaHeatmap";
const PRELOAD_PATTERNS_KEY = "tabulaPreloadPatterns";
const ACHIEVEMENTS_KEY = "tabulaAchievements";
const ACHIEVEMENTS_PENDING_KEY = "tabulaAchievementsPending";
const SESSIONS_KEY = "tabOrganizerSessions";

let settingsCache = { ...SETTINGS_DEFAULTS };
const recentlyCreatedTabs = new Map();
const recentlyHandledTabs = new Map();
const suppressedTabs = new Map();
let achievementRefreshTimer = null;
let achievementDotIcons = null;
let achievementDotFallback = false;

/* ── Infrastructure: settings readiness, storage mutex, write buffers ── */

// MV3 service workers cold-start with default settings; every listener must
// `await ready()` before reading settingsCache. Re-assignable on refresh.
let settingsLoaded = false;
let settingsReady = Promise.resolve();
function ready() { return settingsReady.catch(() => {}); }
function reloadSettings() { settingsReady = refreshSettingsCache(); return ready(); }

// Per-key promise-chain mutex for read-modify-write on extension storage.
// `updater(current)` may return a new value (stored) or undefined (no write).
const storageLocks = new Map();
function updateStorageKey(key, updater, fallback, area) {
  const store = area === "session" ? chrome.storage.session : chrome.storage.local;
  const lockKey = `${area || "local"}:${key}`;
  const prev = storageLocks.get(lockKey) || Promise.resolve();
  const run = prev.then(async () => {
    const data = await store.get({ [key]: fallback });
    const current = data[key];
    const next = await updater(current);
    if (next === undefined) return current;
    await store.set({ [key]: next });
    return next;
  });
  const tail = run.catch(() => {});
  storageLocks.set(lockKey, tail);
  tail.then(() => { if (storageLocks.get(lockKey) === tail) storageLocks.delete(lockKey); });
  return run;
}

// Buffered high-frequency writers (analytics counters, activity log). Flushed
// through the mutex on a short debounce and before long awaits.
const BUFFER_FLUSH_MS = 800;
const analyticsBuffer = Object.create(null);
let analyticsFlushTimer = null;
const activityBuffer = [];
let activityFlushTimer = null;

function flushAnalytics() {
  if (analyticsFlushTimer) { clearTimeout(analyticsFlushTimer); analyticsFlushTimer = null; }
  const keys = Object.keys(analyticsBuffer);
  if (!keys.length) return Promise.resolve();
  const delta = {};
  for (const k of keys) { delta[k] = analyticsBuffer[k]; delete analyticsBuffer[k]; }
  return updateStorageKey(ANALYTICS_KEY, (cur) => {
    const analytics = cur && typeof cur === "object" && !Array.isArray(cur) ? cur : {};
    for (const [k, v] of Object.entries(delta)) analytics[k] = (analytics[k] || 0) + v;
    analytics.updatedAt = Date.now();
    return analytics;
  }, {}).catch((err) => log("analytics:flush-error", err));
}

function flushActivity() {
  if (activityFlushTimer) { clearTimeout(activityFlushTimer); activityFlushTimer = null; }
  if (!activityBuffer.length) return Promise.resolve();
  const entries = activityBuffer.splice(0, activityBuffer.length).reverse(); // newest first
  return updateStorageKey(ACTIVITY_LOG_KEY, (cur) => {
    const actLog = Array.isArray(cur) ? cur : [];
    return entries.concat(actLog).slice(0, 1000);
  }, []).catch((err) => log("activityLog:flush-error", err));
}

function flushBuffers() { return Promise.all([flushAnalytics(), flushActivity()]); }

if (chrome.runtime && chrome.runtime.onSuspend) {
  chrome.runtime.onSuspend.addListener(() => { flushBuffers(); });
}

// Global "extension is creating tabs" guard (restores, reopen). Automation
// such as domain budget skips enforcement while it is active.
let restoreGuardCount = 0;
let restoreGuardUntil = 0;
async function withRestoreGuard(fn) {
  restoreGuardCount += 1;
  try {
    return await fn();
  } finally {
    restoreGuardCount = Math.max(0, restoreGuardCount - 1);
    restoreGuardUntil = Date.now() + 3000;
  }
}
function isRestoreActive() {
  return restoreGuardCount > 0 || Date.now() < restoreGuardUntil;
}

const ACTION_ICON_PATHS = {
  16: "icons/icon-16.png",
  48: "icons/icon-48.png",
  128: "icons/icon-128.png"
};

/* ── Settings ── */

function loadBgSettings() {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.local) {
      const fallbackLang = typeof getDefaultLocale === "function" ? getDefaultLocale() : SETTINGS_DEFAULTS.language;
      resolve({ ...SETTINGS_DEFAULTS, language: fallbackLang });
      return;
    }
    chrome.storage.local.get(SETTINGS_DEFAULTS, (data) => {
      chrome.storage.local.get(["language"], (langData) => {
        const hasStoredLanguage = Object.prototype.hasOwnProperty.call(langData, "language");
        let language = data.language;
        if (!hasStoredLanguage || !language) {
          language = typeof getDefaultLocale === "function" ? getDefaultLocale() : SETTINGS_DEFAULTS.language;
          chrome.storage.local.set({ language });
        } else if (typeof resolveLocale === "function") {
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

async function refreshSettingsCache() {
  settingsCache = await loadBgSettings();
  await migrateCleanupSettings();
  await refreshI18n();
  await normalizeLocalizedDefaults();
  settingsLoaded = true;
}

async function migrateCleanupSettings() {
  if (settingsCache.closeOldTabsEnabled) return;
  if (!settingsCache.cleanupEnabled) return;
  const patch = {
    closeOldTabsEnabled: true,
    closeOldTabsDays: settingsCache.cleanupDays,
    closeOldTabsIncludePinned: settingsCache.cleanupIncludePinned,
    closeOldTabsExcludeDomains: settingsCache.cleanupExcludeDomains,
    cleanupEnabled: false
  };
  settingsCache = { ...settingsCache, ...patch };
  await chrome.storage.local.set(patch);
}

async function refreshI18n() {
  const locale = settingsCache.language || "en";
  try {
    await loadLocale(locale);
  } catch (err) {
    log("i18n:load-error", err);
  }
}

async function normalizeLocalizedDefaults() {
  const defaultOldTabsTitle = SETTINGS_DEFAULTS.oldTabsGroupTitle;
  const localizedOldTabsTitle = t("default_old_tabs_group");
  if (localizedOldTabsTitle === "default_old_tabs_group") return;
  if (!settingsCache.oldTabsGroupTitle || settingsCache.oldTabsGroupTitle === defaultOldTabsTitle) {
    if (settingsCache.oldTabsGroupTitle !== localizedOldTabsTitle) {
      settingsCache.oldTabsGroupTitle = localizedOldTabsTitle;
      await chrome.storage.local.set({ oldTabsGroupTitle: localizedOldTabsTitle });
    }
  }
}

/* ── Domain helpers (delegate to shared.js) ── */

function parseExcludeDomains(value) {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

function isExcludedDomain(hostname, excludeList) {
  if (!hostname) return true;
  return excludeList.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

/* ── TTL tracking ── */

function markRecent(map, tabId, ttlMs = 10000) {
  map.set(tabId, Date.now());
  setTimeout(() => map.delete(tabId), ttlMs);
}

function wasRecentlyMarked(map, tabId, ttlMs = 10000) {
  const ts = map.get(tabId);
  if (!ts) return false;
  if (Date.now() - ts > ttlMs) {
    map.delete(tabId);
    return false;
  }
  return true;
}

function suppressTabs(tabIds, ttlMs = 10000) {
  (tabIds || []).filter(Boolean).forEach((tabId) => markRecent(suppressedTabs, tabId, ttlMs));
}

function isSuppressed(tabId) {
  return wasRecentlyMarked(suppressedTabs, tabId, 10000);
}

/* ── Analytics ── */

async function incrementAnalytics(key, delta = 1) {
  if (!settingsCache.analyticsEnabled) return;
  if (typeof key !== "string" || !key) return;
  const d = Number(delta);
  if (!Number.isFinite(d)) return;
  analyticsBuffer[key] = (analyticsBuffer[key] || 0) + d;
  if (!analyticsFlushTimer) analyticsFlushTimer = setTimeout(flushAnalytics, BUFFER_FLUSH_MS);
}

function getDateKey(timestamp = Date.now()) {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getUtcDateKey(timestamp = Date.now()) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function getDateKeyFromDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeHeatmapData(raw) {
  if (raw && raw.byDate) {
    return { version: 2, byDate: raw.byDate, updatedAt: raw.updatedAt || Date.now() };
  }
  if (raw && typeof raw === "object" && Object.keys(raw).length) {
    const byDate = { [getDateKey()]: raw };
    return { version: 2, byDate, migratedAt: Date.now() };
  }
  return { version: 2, byDate: {} };
}

function getDateKeysForRange(days) {
  const keys = [];
  const current = new Date();
  current.setHours(0, 0, 0, 0);
  for (let i = 0; i < days; i++) {
    keys.push(getDateKeyFromDate(current));
    current.setDate(current.getDate() - 1);
  }
  return keys;
}

function aggregateHeatmapByRange(byDate, days) {
  const result = {};
  if (!days || !byDate) return result;
  const keys = getDateKeysForRange(days);
  for (const dateKey of keys) {
    const dayMap = byDate[dateKey];
    if (!dayMap) continue;
    for (const [key, value] of Object.entries(dayMap)) {
      result[key] = (result[key] || 0) + (value || 0);
    }
  }
  return result;
}

async function computeAnalyticsSnapshot() {
  const [tabs, groups] = await Promise.all([tabsQuery({}), tabGroupsQuery({})]);
  const now = Date.now();
  const webTabs = tabs.filter((tab) => isWebUrl(tab.url || tab.pendingUrl));

  const domainCounts = new Map();
  for (const tab of webTabs) {
    const url = tab.url || tab.pendingUrl;
    const domain = getDomainFromUrl(url, { collapseSubdomains: settingsCache.collapseSubdomains });
    domainCounts.set(domain, (domainCounts.get(domain) || 0) + 1);
  }

  const normalizedMap = new Map();
  for (const tab of webTabs) {
    const key = normalizeUrl(tab.url || tab.pendingUrl, settingsCache.duplicatesMatchMode);
    if (!key) continue;
    if (!normalizedMap.has(key)) normalizedMap.set(key, 0);
    normalizedMap.set(key, normalizedMap.get(key) + 1);
  }

  let duplicateGroups = 0;
  let duplicateTabs = 0;
  for (const count of normalizedMap.values()) {
    if (count > 1) {
      duplicateGroups += 1;
      duplicateTabs += count - 1;
    }
  }

  const oldCutoff = now - (Number(settingsCache.oldTabsDays) || 2) * 86400000;
  const closeCutoff = now - (Number(settingsCache.closeOldTabsDays) || 7) * 86400000;

  const oldTabs = tabs.filter((tab) => tab.lastAccessed && tab.lastAccessed < oldCutoff).length;
  const closeOldTabs = tabs.filter((tab) => tab.lastAccessed && tab.lastAccessed < closeCutoff).length;

  const dateLocal = getDateKey(now);
  const dateUtc = getUtcDateKey(now);
  return {
    date: dateLocal,
    dateLocal,
    dateUtc,
    timestamp: now,
    totals: {
      totalTabs: tabs.length,
      webTabs: webTabs.length,
      pinnedTabs: tabs.filter((tab) => tab.pinned).length,
      groupCount: groups.length,
      groupedTabs: tabs.filter((tab) => typeof tab.groupId === "number" && tab.groupId >= 0).length,
      domainCount: domainCounts.size,
      duplicateGroups,
      duplicateTabs,
      oldTabs,
      closeOldTabs
    },
    topDomains: Array.from(domainCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([domain, count]) => ({ domain, count }))
  };
}

async function upsertAnalyticsHistory(snapshot) {
  if (!settingsCache.analyticsEnabled) return;
  await updateStorageKey(ANALYTICS_HISTORY_KEY, (cur) => {
    const history = Array.isArray(cur) ? cur : [];
    const key = snapshot.dateLocal || snapshot.date;
    const next = history.filter((entry) => (entry.dateLocal || entry.date) !== key);
    next.push(snapshot);
    next.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    return next.slice(-60);
  }, []);
}

async function ensureDailySnapshot() {
  if (!settingsCache.analyticsEnabled) return;
  const data = await chrome.storage.local.get({ [ANALYTICS_HISTORY_KEY]: [] });
  const history = Array.isArray(data[ANALYTICS_HISTORY_KEY]) ? data[ANALYTICS_HISTORY_KEY] : [];
  const today = getDateKey();
  if (history.some((entry) => (entry.dateLocal || entry.date) === today)) return;
  const snapshot = await computeAnalyticsSnapshot();
  await upsertAnalyticsHistory(snapshot);
}

/* ── Tab focus/duplicate handling ── */

async function focusExistingTab(tab) {
  if (!tab || !tab.id) return;
  try {
    await chrome.windows.update(tab.windowId, { focused: true });
    await updateTab(tab.id, { active: true });
  } catch (err) {
    log("focusTab:error", err);
  }
}

async function handleFocusExisting(tab) {
  if (!settingsCache.focusExistingEnabled) return false;
  if (!wasRecentlyMarked(recentlyCreatedTabs, tab.id)) return false;
  if (wasRecentlyMarked(recentlyHandledTabs, tab.id, 3000)) return false;

  const url = tab.url || tab.pendingUrl;
  if (!url || isSkippableUrl(url)) return false;

  const key = normalizeUrl(url, settingsCache.focusExistingMatchMode);
  if (!key) return false;

  const tabs = await tabsQuery({});
  const matches = tabs.filter((candidate) => {
    if (candidate.id === tab.id) return false;
    if (!!candidate.incognito !== !!tab.incognito) return false;
    if (wasRecentlyMarked(recentlyHandledTabs, candidate.id, 3000)) return false;
    const candidateKey = normalizeUrl(candidate.url || candidate.pendingUrl, settingsCache.focusExistingMatchMode);
    return candidateKey && candidateKey === key;
  });

  if (!matches.length) return false;
  if (tab.pinned && !settingsCache.focusExistingIncludePinned) return false;
  if (tab.audible) return false;

  const target = matches.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  await focusExistingTab(target);

  markRecent(recentlyHandledTabs, tab.id, 3000);
  markRecent(recentlyHandledTabs, target.id, 3000);
  await closeTabsRecorded([tab], "focusExisting");
  incrementAnalytics("focusExisting");
  return true;
}

async function handleDuplicateNavigation(tab) {
  if (!settingsCache.duplicatesAutoCloseEnabled) return false;
  if (wasRecentlyMarked(recentlyHandledTabs, tab.id, 3000)) return false;

  const url = tab.url || tab.pendingUrl;
  if (!url || isSkippableUrl(url)) return false;

  const key = normalizeUrl(url, settingsCache.duplicatesMatchMode);
  if (!key) return false;

  const tabs = await tabsQuery({});
  const matches = tabs.filter((candidate) => {
    if (candidate.id === tab.id) return false;
    // Never match a tab already handled (being closed) in this batch, or
    // both copies could end up closed.
    if (wasRecentlyMarked(recentlyHandledTabs, candidate.id, 3000)) return false;
    if (!!candidate.incognito !== !!tab.incognito) return false;
    const candidateKey = normalizeUrl(candidate.url || candidate.pendingUrl, settingsCache.duplicatesMatchMode);
    return candidateKey && candidateKey === key;
  });

  if (!matches.length) return false;
  if (tab.pinned && !settingsCache.duplicatesAutoCloseIncludePinned) return false;
  if (tab.audible) return false;

  const target = matches.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  await focusExistingTab(target);
  markRecent(recentlyHandledTabs, tab.id, 3000);
  markRecent(recentlyHandledTabs, target.id, 3000);
  await closeTabsRecorded([tab], "duplicateNav");
  incrementAnalytics("duplicatesAutoClosed");
  return true;
}

/* ── Old tabs grouping ── */

async function runOldTabsGrouping() {
  if (!settingsCache.oldTabsEnabled) return;
  const targetTitle = settingsCache.oldTabsGroupTitle || t("default_old_tabs_group");
  const fallbackTitle = SETTINGS_DEFAULTS.oldTabsGroupTitle;
  const days = Number(settingsCache.oldTabsDays) || 1;
  const cutoff = Date.now() - days * 86400000;

  try {
    const [tabs, groups] = await Promise.all([tabsQuery({}), tabGroupsQuery({})]);
    const byWindow = new Map();
    const oldGroupByWindow = new Map();

    for (const group of groups) {
      if (group.title === targetTitle || group.title === fallbackTitle) {
        if (group.title !== targetTitle) {
          try { await updateGroup(group.id, { title: targetTitle }); } catch (err) { log("oldTabsGrouping:rename-error", err); }
        }
        oldGroupByWindow.set(group.windowId, group.id);
      }
    }

    for (const tab of tabs) {
      if (!tab || !tab.id) continue;
      if (tab.active) continue;
      if (!settingsCache.oldTabsIncludePinned && tab.pinned) continue;
      if (!tab.lastAccessed || tab.lastAccessed > cutoff) continue;
      const url = tab.url || tab.pendingUrl;
      if (!url || isSkippableUrl(url)) continue;
      const oldGroupId = oldGroupByWindow.get(tab.windowId);
      if (oldGroupId && tab.groupId === oldGroupId) continue;
      if (!byWindow.has(tab.windowId)) byWindow.set(tab.windowId, []);
      byWindow.get(tab.windowId).push(tab);
    }

    if (!byWindow.size) return;

    for (const [windowId, tabsToMove] of byWindow.entries()) {
      try {
        const windowGroups = await tabGroupsQuery({ windowId });
        const existing = windowGroups.find((group) => group.title === targetTitle || group.title === fallbackTitle);
        const allTabIds = tabsToMove.map((tab) => tab.id);
        const tabIds = allTabIds.slice();
        let groupId = existing ? existing.id : null;

        if (!groupId) {
          const firstId = tabIds.shift();
          groupId = await groupTabIds({ tabIds: [firstId] });
          await updateGroup(groupId, {
            title: targetTitle,
            color: settingsCache.oldTabsGroupColor,
            collapsed: !!settingsCache.oldTabsCollapse
          });
        } else if (existing && existing.title !== targetTitle) {
          try { await updateGroup(groupId, { title: targetTitle }); } catch (err) { log("oldTabsGrouping:rename-error", err); }
        }

        if (tabIds.length) {
          await groupTabIds({ groupId, tabIds });
        }

        if (settingsCache.oldTabsCollapse) {
          await updateGroup(groupId, { collapsed: true });
        }
        if (settingsCache.oldTabsDiscard) {
          for (const id of allTabIds) {
            try { chrome.tabs.discard(id).catch(() => {}); } catch {}
          }
          incrementAnalytics("oldTabsDiscarded", allTabIds.length);
        }
        incrementAnalytics("oldTabsGrouped", allTabIds.length);
      } catch (err) {
        log("oldTabsGrouping:window-error", { windowId, error: err });
      }
    }
  } catch (err) {
    log("oldTabsGrouping:error", err);
  }
}

/* ── Close old tabs ── */

function getCloseOldTabsSettings() {
  const enabled = settingsCache.closeOldTabsEnabled || settingsCache.cleanupEnabled;
  const days = settingsCache.closeOldTabsEnabled
    ? settingsCache.closeOldTabsDays
    : settingsCache.cleanupDays;
  const includePinned = settingsCache.closeOldTabsEnabled
    ? settingsCache.closeOldTabsIncludePinned
    : settingsCache.cleanupIncludePinned;
  const excludeDomains = settingsCache.closeOldTabsEnabled
    ? settingsCache.closeOldTabsExcludeDomains
    : settingsCache.cleanupExcludeDomains;
  return { enabled, days: Number(days) || 1, includePinned, excludeDomains };
}

async function runCloseOldTabs(ruleOverride) {
  const rule = ruleOverride || getCloseOldTabsSettings();
  // The global rule is opt-in. Per-domain TTLs (from `hibernateDomainWeights`)
  // run independently — they apply even when global close-old-tabs is off,
  // because a user opting into a per-domain TTL is explicit consent for
  // that domain alone.
  await runPerDomainTtlCleanup();
  if (!rule.enabled) return;

  const cutoff = Date.now() - rule.days * 86400000;
  const excludeList = parseExcludeDomains(rule.excludeDomains);

  try {
    const tabs = await tabsQuery({});
    const candidates = [];

    for (const tab of tabs) {
      if (!tab || !tab.id) continue;
      if (!rule.includePinned && tab.pinned) continue;
      if (tab.active || tab.audible || tab.incognito) continue;
      if (!tab.lastAccessed || tab.lastAccessed > cutoff) continue;
      const url = tab.url || tab.pendingUrl;
      if (!url || isSkippableUrl(url)) continue;
      const hostname = getHostname(url);
      if (isExcludedDomain(hostname, excludeList)) continue;
      candidates.push(tab);
    }

    if (!candidates.length) return;
    const closed = await closeTabsRecorded(candidates, "closeOldTabs");
    if (closed.length) {
      incrementAnalytics("closeOldTabsClosed", closed.length);
      log("closeOldTabs:removed", { count: closed.length });
    }
  } catch (err) {
    log("closeOldTabs:error", err);
  }
}

/**
 * Per-domain TTL cleanup. Reads `hibernateDomainWeights` and looks for
 * entries with `ttlHours > 0`. Tabs whose hostname matches (with parent
 * fallback) and whose `lastAccessed` is older than the TTL get closed.
 *
 * Pinned, active, and audible tabs are exempt — same hard floor as the
 * hibernation scorer. Runs once per `runCloseOldTabs` tick (daily).
 */
async function runPerDomainTtlCleanup() {
  const weights = settingsCache.hibernateDomainWeights;
  if (!weights || typeof weights !== "object") return;
  const hasAnyTtl = Object.values(weights).some(v =>
    v && typeof v === "object" && Number.isFinite(v.ttlHours) && v.ttlHours > 0);
  if (!hasAnyTtl) return;

  try {
    const tabs = await tabsQuery({});
    const candidates = [];
    const now = Date.now();
    for (const tab of tabs) {
      if (!tab || !tab.id) continue;
      if (tab.active || tab.pinned || tab.audible || tab.incognito) continue;
      const ttlHours = lookupDomainTtlHours(tab, weights);
      if (ttlHours == null) continue;
      const last = tab.lastAccessed || 0;
      if (now - last < ttlHours * 3600 * 1000) continue;
      candidates.push(tab);
    }
    if (!candidates.length) return;
    const closed = await closeTabsRecorded(candidates, "perDomainTtl");
    if (closed.length) {
      incrementAnalytics("perDomainTtlClosed", closed.length);
      logActivity("perDomainTtl:close", { count: closed.length });
    }
  } catch (err) {
    log("perDomainTtl:error", err);
  }
}

/* ── Auto group rules ── */

async function applyAutoGroupRules(tab) {
  if (!settingsCache.autoGroupEnabled) return;
  const url = tab.url || tab.pendingUrl;
  if (!url || isSkippableUrl(url)) return;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }

  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || "/";
  const rules = Array.isArray(settingsCache.autoGroupRules) ? settingsCache.autoGroupRules : [];

  for (const rule of rules) {
    if (!rule || !rule.enabled) continue;
    const domain = String(rule.domain || "").trim().toLowerCase();
    if (!domain) continue;
    // Feature 8: Regex matching
    if (settingsCache.featureRegexAutoGroup && rule.regexPattern) {
      try {
        const re = new RegExp(rule.regexPattern, "i");
        if (!re.test(url)) continue;
      } catch {
        continue; // Invalid regex, skip rule
      }
    } else if (!(hostname === domain || hostname.endsWith(`.${domain}`))) {
      continue;
    }
    if (rule.pathContains) {
      const needle = String(rule.pathContains).trim();
      if (needle && !pathname.includes(needle)) continue;
    }

    const title = rule.groupTitle || t("default_grouped_title");
    const color = rule.groupColor || "grey";

    try {
      const groups = await tabGroupsQuery({ windowId: tab.windowId });
      const existing = groups.find((group) => group.title === title && group.color === color);
      let groupId = existing ? existing.id : null;
      if (!groupId) {
        groupId = await groupTabIds({ tabIds: [tab.id] });
        await updateGroup(groupId, { title, color, collapsed: !!rule.collapse });
      } else if (tab.groupId !== groupId) {
        await groupTabIds({ groupId, tabIds: [tab.id] });
        if (rule.collapse) {
          await updateGroup(groupId, { collapsed: true });
        }
      }
      incrementAnalytics("autoGrouped");
    } catch (err) {
      log("autoGroup:error", { rule: rule.domain, error: err });
    }
    break;
  }
}

/* ── Auto sort ungrouped tabs by domain ── */

let sortByDomainTimer = null;

function scheduleSortByDomain() {
  if (!settingsCache.autoSortByDomainEnabled) return;
  if (sortByDomainTimer) clearTimeout(sortByDomainTimer);
  sortByDomainTimer = setTimeout(sortUngroupedTabsByDomain, 500);
}

async function sortUngroupedTabsByDomain() {
  sortByDomainTimer = null;
  if (!settingsCache.autoSortByDomainEnabled) return;

  try {
    const windows = await new Promise((r) => chrome.windows.getAll({ populate: false }, r));
    for (const win of windows) {
      const tabs = await tabsQuery({ windowId: win.id });
      const ungrouped = tabs.filter((t) => t.groupId === -1 && !t.pinned);
      if (ungrouped.length < 2) continue;

      const sorted = ungrouped.slice().sort((a, b) => {
        const da = domainOf(a);
        const db = domainOf(b);
        if (da !== db) return da.localeCompare(db);
        return a.index - b.index;
      });

      // Check if already in order
      const alreadySorted = sorted.every((t, i) => t.id === ungrouped[i].id);
      if (alreadySorted) continue;

      // Move tabs to match sorted order
      // Find the first index of ungrouped tabs to anchor moves
      const startIndex = ungrouped.reduce((min, t) => Math.min(min, t.index), Infinity);
      // Skip the leading run that is already in place, then move the rest in
      // one batched call (consecutive indices, in the given order).
      let skip = 0;
      while (skip < sorted.length &&
             sorted[skip].id === ungrouped[skip].id &&
             ungrouped[skip].index === startIndex + skip) skip += 1;
      const rest = sorted.slice(skip).map((t) => t.id);
      if (!rest.length) continue;
      await new Promise((r) => chrome.tabs.move(rest, { index: startIndex + skip }, () => {
        if (chrome.runtime.lastError) log("autoSortByDomain:move-error", chrome.runtime.lastError.message);
        r();
      }));
    }
  } catch (err) {
    log("autoSortByDomain:error", err);
  }
}

function domainOf(tab) {
  try {
    return new URL(tab.url || tab.pendingUrl || "").hostname.toLowerCase();
  } catch {
    return "";
  }
}

/* ── Snooze ── */

async function getSnoozes() {
  const data = await chrome.storage.local.get({ [SNOOZE_KEY]: [] });
  return Array.isArray(data[SNOOZE_KEY]) ? data[SNOOZE_KEY] : [];
}

async function setSnoozes(list) {
  await updateStorageKey(SNOOZE_KEY, () => list, []);
}

function addSnooze(snooze) {
  return updateStorageKey(SNOOZE_KEY, (cur) => [snooze, ...(Array.isArray(cur) ? cur : [])], []);
}

function removeSnoozes(ids) {
  const set = new Set(ids);
  return updateStorageKey(SNOOZE_KEY, (cur) =>
    (Array.isArray(cur) ? cur : []).filter((item) => !set.has(item.id)), []);
}

async function scheduleSnoozeAlarmIfNeeded() {
  const snoozes = await getSnoozes();
  if (!snoozes.length) {
    chrome.alarms.clear(SNOOZE_ALARM);
    return;
  }
  await ensureAlarm(SNOOZE_ALARM, 15);
}

async function createSnoozeFromTab(hours) {
  const tabs = await tabsQuery({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || !tab.id) return null;
  const url = tab.url || tab.pendingUrl;
  if (!url || isSkippableUrl(url)) return null;
  const restoreAt = Date.now() + hours * 3600000;
  const snooze = {
    id: String(Date.now()),
    createdAt: Date.now(),
    restoreAt,
    windowId: tab.windowId,
    tabs: [{
      url, title: tab.title || "", pinned: !!tab.pinned,
      groupTitle: null, groupColor: null, groupCollapsed: false, active: true
    }]
  };
  await addSnooze(snooze);
  try { chrome.tabs.remove(tab.id).catch((err) => log("snooze:remove-error", err)); } catch (err) { log("snooze:remove-error", err); }
  incrementAnalytics("snoozed", 1);
  scheduleSnoozeAlarmIfNeeded();
  return snooze;
}

async function createSnoozeFromWindow(hours) {
  const tabs = await tabsQuery({ currentWindow: true });
  if (!tabs.length) return null;
  const groups = await tabGroupsQuery({ windowId: tabs[0].windowId });
  const groupMap = new Map(groups.map((group) => [group.id, group]));
  const restoreAt = Date.now() + hours * 3600000;
  const payload = [];
  const tabIdsToClose = [];

  for (const tab of tabs) {
    const url = tab.url || tab.pendingUrl || "";
    if (!url || isSkippableUrl(url)) continue;
    const group = groupMap.get(tab.groupId);
    payload.push({
      url, title: tab.title || "", pinned: !!tab.pinned,
      groupTitle: group ? group.title || t("default_group_title") : null,
      groupColor: group ? group.color || "grey" : null,
      groupCollapsed: group ? !!group.collapsed : false,
      active: !!tab.active
    });
    tabIdsToClose.push(tab.id);
  }

  if (!payload.length) return null;
  const snooze = {
    id: String(Date.now()),
    createdAt: Date.now(),
    restoreAt,
    windowId: tabs[0].windowId,
    tabs: payload
  };
  await addSnooze(snooze);
  try { chrome.tabs.remove(tabIdsToClose).catch((err) => log("snooze:remove-error", err)); } catch (err) { log("snooze:remove-error", err); }
  incrementAnalytics("snoozed", payload.length);
  scheduleSnoozeAlarmIfNeeded();
  return snooze;
}

function getWindow(windowId) {
  return new Promise((resolve) => {
    chrome.windows.get(windowId, { populate: false }, (win) => {
      if (chrome.runtime.lastError) { resolve(null); return; }
      resolve(win);
    });
  });
}

function getLastFocusedWindow() {
  return new Promise((resolve) => {
    chrome.windows.getLastFocused({ populate: false }, (win) => {
      if (chrome.runtime.lastError) { resolve(null); return; }
      resolve(win);
    });
  });
}

async function restoreSnooze(snooze) {
  await flushBuffers();
  const created = await withRestoreGuard(() => restoreSnoozeInner(snooze));
  return typeof created === "number" ? created : 0;
}

async function restoreSnoozeInner(snooze) {
  if (!snooze || !Array.isArray(snooze.tabs) || !snooze.tabs.length) return 0;

  let targetWindow = await getWindow(snooze.windowId);
  if (!targetWindow) {
    targetWindow = await getLastFocusedWindow();
  }

  const tabs = snooze.tabs.filter((tab) => tab.url);
  if (!tabs.length) return 0;

  let windowId = targetWindow ? targetWindow.id : null;
  const createdItems = [];

  if (!windowId) {
    const first = tabs[0];
    const win = await createWindow({ url: first.url, focused: true });
    if (!win) return 0;
    windowId = win.id;
    if (win.tabs && win.tabs[0]) {
      createdItems.push({ info: first, tab: win.tabs[0] });
      suppressTabs([win.tabs[0].id]);
    }
  }

  if (createdItems.length) {
    const firstInfo = tabs[0];
    if (firstInfo.pinned) {
      try { await updateTab(createdItems[0].tab.id, { pinned: true }); } catch (err) { log("snooze:pin-error", err); }
    }
  } else {
    const firstInfo = tabs[0];
    try {
      const created = await createTab({
        windowId, url: firstInfo.url, active: !!firstInfo.active, pinned: !!firstInfo.pinned
      });
      if (created && created.id) {
        createdItems.push({ info: firstInfo, tab: created });
        suppressTabs([created.id]);
      }
    } catch (err) {
      log("snooze:first-tab-error", err);
    }
  }

  for (let i = 1; i < tabs.length; i += 1) {
    const info = tabs[i];
    try {
      const created = await createTab({
        windowId, url: info.url, active: false, pinned: !!info.pinned
      });
      if (created && created.id) {
        createdItems.push({ info, tab: created });
        suppressTabs([created.id]);
      }
    } catch (err) {
      log("snooze:restore-tab-failed", { url: info.url, error: err });
    }
  }

  const grouped = new Map();
  for (const item of createdItems) {
    const info = item.info;
    if (!info || !info.groupTitle) continue;
    const key = `${info.groupTitle}::${info.groupColor || "grey"}::${info.groupCollapsed}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        title: info.groupTitle,
        color: info.groupColor || "grey",
        collapsed: !!info.groupCollapsed,
        tabIds: []
      });
    }
    grouped.get(key).tabIds.push(item.tab.id);
  }

  for (const group of grouped.values()) {
    if (!group.tabIds.length) continue;
    try {
      const groupId = await groupTabIds({ tabIds: group.tabIds });
      await updateGroup(groupId, {
        title: group.title, color: group.color, collapsed: group.collapsed
      });
    } catch (err) {
      log("snooze:group-error", err);
    }
  }

  const activeItem = createdItems.find((item) => item.info && item.info.active);
  if (activeItem) {
    try { await updateTab(activeItem.tab.id, { active: true }); } catch (err) { log("snooze:activate-error", err); }
  }

  if (createdItems.length) incrementAnalytics("snoozeRestored", createdItems.length);
  return createdItems.length;
}

const restoringSnoozeIds = new Set();

async function restoreDueSnoozes() {
  const snoozes = await getSnoozes();
  if (!snoozes.length) return;
  const now = Date.now();
  const due = snoozes.filter((item) => item.restoreAt && item.restoreAt <= now && !restoringSnoozeIds.has(item.id));

  const restoredIds = [];
  for (const item of due) {
    restoringSnoozeIds.add(item.id);
    try {
      const created = await restoreSnooze(item);
      if (created > 0) restoredIds.push(item.id);
      else log("snooze:restore-nothing-created", { id: item.id });
    } catch (err) {
      log("snooze:restore-error", err);
    } finally {
      restoringSnoozeIds.delete(item.id);
    }
  }

  // Re-read under the mutex: snoozes created/deleted meanwhile are kept.
  if (restoredIds.length) await removeSnoozes(restoredIds);
  await scheduleSnoozeAlarmIfNeeded();
}

async function applyRulesToAllTabs() {
  const tabs = await tabsQuery({});
  for (const tab of tabs) {
    await applyAutoGroupRules(tab);
  }
}

/* ── Feature 3: Domain Budget ── */

async function enforceDomainBudget(tab) {
  if (!settingsCache.featureDomainBudget) return;
  if (!tab || tab.incognito) return;
  // Give extension-driven creations time to register suppression / the
  // restore guard before judging the tab, and re-read its final URL.
  await new Promise((r) => setTimeout(r, 1500));
  if (isRestoreActive() || isSuppressed(tab.id)) return;
  let current = null;
  try { current = await chrome.tabs.get(tab.id); } catch { return; }
  if (!current) return;
  const url = current.url || current.pendingUrl;
  if (!url || isSkippableUrl(url)) return;
  const domain = getDomainFromUrl(url, { collapseSubdomains: settingsCache.collapseSubdomains });
  const budgets = settingsCache.domainBudgets || {};
  const limit = budgets[domain] || settingsCache.domainBudgetDefault;
  if (!limit || limit <= 0) return;

  const allTabs = await tabsQuery({});
  const domainTabs = allTabs.filter((t) => {
    if (t.incognito) return false;
    const u = t.url || t.pendingUrl;
    return u && getDomainFromUrl(u, { collapseSubdomains: settingsCache.collapseSubdomains }) === domain;
  });

  if (domainTabs.length <= limit) return;

  const sorted = domainTabs
    .filter((t) => t.id !== tab.id && !t.active && !t.pinned && !t.audible &&
      !isSuppressed(t.id) && !wasRecentlyMarked(recentlyCreatedTabs, t.id, 15000))
    .sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));

  const excess = domainTabs.length - limit;
  const victims = sorted.slice(0, excess);
  if (victims.length) {
    const closed = await closeTabsRecorded(victims, "domainBudget");
    logActivity("domainBudget", { domain, closed: closed.length });
    incrementAnalytics("domainBudgetClosed", closed.length);
  }
}

/* ── Feature 4: Reading Queue ── */

async function getReadingQueue() {
  const data = await chrome.storage.local.get({ [READING_QUEUE_KEY]: [] });
  return Array.isArray(data[READING_QUEUE_KEY]) ? data[READING_QUEUE_KEY] : [];
}

async function addToReadingQueue(url, title) {
  if (!settingsCache.featureReadingQueue) return null;
  // Only web pages: context-menu links are page-controlled, and queued items are
  // opened later with tabs.create (javascript:/data:/file:/custom protocols must never get in).
  if (!isWebUrl(url)) return null;
  const item = { id: String(Date.now()), url, title: title || url, addedAt: Date.now() };
  await updateStorageKey(READING_QUEUE_KEY, (cur) => {
    const queue = Array.isArray(cur) ? cur : [];
    queue.unshift(item);
    return queue.slice(0, 200);
  }, []);
  logActivity("readingQueue:add", { url, title });
  return item;
}

async function removeFromReadingQueue(itemId) {
  await updateStorageKey(READING_QUEUE_KEY, (cur) =>
    (Array.isArray(cur) ? cur : []).filter((item) => item.id !== itemId), []);
}

/* ── Feature 5: Closed Tab History ── */

// tabId -> { url, title, favIconUrl, windowId, incognito, pinned }.
// Kept in memory and mirrored to chrome.storage.session so it survives MV3
// service-worker termination (the old in-memory 30s cache missed most closes).
const TAB_CACHE_KEY = "tabulaTabCache";
const tabInfoCache = new Map();
let tabInfoLoaded = null;
let tabInfoPersistTimer = null;
const recordedClosedTabs = new Map();

function loadTabInfoCache() {
  if (!tabInfoLoaded) {
    tabInfoLoaded = (async () => {
      try {
        if (!chrome.storage.session) return;
        const data = await chrome.storage.session.get({ [TAB_CACHE_KEY]: {} });
        for (const [id, info] of Object.entries(data[TAB_CACHE_KEY] || {})) {
          const n = Number(id);
          if (!tabInfoCache.has(n) && info && typeof info === "object") tabInfoCache.set(n, info);
        }
      } catch (err) {
        log("tabCache:load-error", err);
      }
    })();
  }
  return tabInfoLoaded;
}

function scheduleTabCachePersist() {
  if (tabInfoPersistTimer) return;
  tabInfoPersistTimer = setTimeout(async () => {
    tabInfoPersistTimer = null;
    try {
      if (!chrome.storage.session) return;
      await loadTabInfoCache();
      await chrome.storage.session.set({ [TAB_CACHE_KEY]: Object.fromEntries(tabInfoCache) });
    } catch (err) {
      log("tabCache:persist-error", err);
    }
  }, 500);
}

function cacheTabForClosure(tab) {
  if (!tab || !tab.id) return;
  const prevEntry = tabInfoCache.get(tab.id);
  const prev = prevEntry || {};
  if (tab.incognito) {
    // Never keep URLs/titles of private tabs, even in session storage.
    if (!prevEntry || prevEntry.url || prevEntry.title || !prevEntry.incognito) {
      tabInfoCache.set(tab.id, { incognito: true });
      scheduleTabCachePersist();
    }
    return;
  }
  const next = {
    url: String(tab.url || tab.pendingUrl || prev.url || "").slice(0, 2000),
    title: String(tab.title || prev.title || "").slice(0, 300),
    favIconUrl: (tab.favIconUrl && tab.favIconUrl.length < 500) ? tab.favIconUrl : (prev.favIconUrl || ""),
    windowId: tab.windowId,
    incognito: false,
    pinned: !!tab.pinned
  };
  tabInfoCache.set(tab.id, next);
  if (!prevEntry || prevEntry.url !== next.url || prevEntry.title !== next.title ||
      prevEntry.pinned !== next.pinned || prevEntry.windowId !== next.windowId) {
    scheduleTabCachePersist();
  }
}

async function warmTabCache() {
  try {
    await loadTabInfoCache();
    const tabs = await tabsQuery({});
    let added = false;
    for (const tab of tabs) {
      if (tab && tab.id && !tabInfoCache.has(tab.id)) { cacheTabForClosure(tab); added = true; }
    }
    if (added) scheduleTabCachePersist();
  } catch (err) {
    log("tabCache:warm-error", err);
  }
}

function addClosedHistoryEntries(entries) {
  if (!entries.length) return Promise.resolve();
  return updateStorageKey(CLOSED_HISTORY_KEY, (cur) => {
    const history = Array.isArray(cur) ? cur : [];
    return entries.concat(history).slice(0, 100);
  }, []);
}

// onRemoved path: records closes the extension did not record itself
// (user closes, window closes, other extensions).
async function recordClosedTab(tabId, removeInfo) {
  await loadTabInfoCache();
  const info = tabInfoCache.get(tabId);
  tabInfoCache.delete(tabId);
  scheduleTabCachePersist();
  if (wasRecentlyMarked(recordedClosedTabs, tabId, 30000)) {
    recordedClosedTabs.delete(tabId);
    return;
  }
  if (!settingsCache.featureClosedHistory) return;
  if (!info || !info.url || info.incognito) return;
  try {
    await addClosedHistoryEntries([{
      id: `${Date.now()}-${tabId}`,
      tabId,
      windowId: removeInfo ? removeInfo.windowId : info.windowId,
      closedAt: Date.now(),
      url: info.url,
      title: info.title || ""
    }]);
  } catch (err) {
    log("closedHistory:error", err);
  }
}

/**
 * Single funnel for every automated close: records closed-history entries
 * BEFORE calling chrome.tabs.remove, then removes tabs one by one so a
 * single already-gone tab does not abort the batch. Returns closed ids.
 */
const closingTabIds = new Set();

async function closeTabsRecorded(tabs, reason) {
  const list = (tabs || []).filter((t) => t && t.id != null && !closingTabIds.has(t.id));
  if (!list.length) return [];
  for (const t of list) closingTabIds.add(t.id);
  if (settingsCache.featureClosedHistory) {
    const now = Date.now();
    const entries = [];
    for (const t of list) {
      const cached = tabInfoCache.get(t.id) || {};
      const url = t.url || t.pendingUrl || cached.url || "";
      if (!url || t.incognito || cached.incognito) continue;
      entries.push({
        id: `${now}-${t.id}`,
        tabId: t.id,
        windowId: t.windowId,
        closedAt: now,
        url,
        title: t.title || cached.title || ""
      });
      markRecent(recordedClosedTabs, t.id, 30000);
    }
    try { await addClosedHistoryEntries(entries); } catch (err) { log("closedHistory:error", err); }
  }
  const closed = [];
  await Promise.all(list.map(async (t) => {
    try {
      await chrome.tabs.remove(t.id);
      closed.push(t.id);
    } catch (err) {
      log("closeTabs:remove-error", { reason, tabId: t.id, error: String((err && err.message) || err) });
    } finally {
      closingTabIds.delete(t.id);
    }
  }));
  return closed;
}

/* ── Feature 6: Activity Log ── */

function logActivity(action, details) {
  if (!settingsCache.featureActivityLog) return;
  activityBuffer.push({ action, details, timestamp: Date.now() });
  if (!activityFlushTimer) activityFlushTimer = setTimeout(flushActivity, BUFFER_FLUSH_MS);
}

/* ── Feature 7: Pinned Tab Guardian ── */

// `wasPinned` is the state recorded BEFORE this update was cached (the
// caller reads it first; previously the cache was overwritten first so the
// guardian never fired). Persisted via the tab info cache (session storage).
async function checkPinnedGuardian(tabId, changeInfo, tab, wasPinned) {
  if (!settingsCache.featurePinnedGuardian) return;
  if (changeInfo.pinned !== false) return;
  if (wasPinned !== true) return;
  // Tab was unpinned — re-pin it and log
  try {
    await updateTab(tabId, { pinned: true });
    const cached = tabInfoCache.get(tabId);
    if (cached) { cached.pinned = true; scheduleTabCachePersist(); }
    logActivity("pinnedGuardian:repin", { tabId, url: tab.url || tab.pendingUrl });
  } catch (err) {
    log("pinnedGuardian:error", err);
  }
}

/* ── Feature 8: Regex Auto-Group (extends applyAutoGroupRules) ── */
// Handled inline in applyAutoGroupRules by checking rule.regexPattern

/* ── Feature 9: Heatmap data ── */

async function recordHeatmapEvent() {
  if (!settingsCache.featureHeatmap) return;
  try {
    const now = new Date();
    const day = now.getDay();
    const hour = now.getHours();
    const dateKey = getDateKeyFromDate(now);
    const key = `${day}:${hour}`;
    await updateStorageKey(HEATMAP_KEY, (cur) => {
      const heatmap = normalizeHeatmapData(cur);
      const dayMap = heatmap.byDate[dateKey] || {};
      dayMap[key] = (dayMap[key] || 0) + 1;
      heatmap.byDate[dateKey] = dayMap;
      heatmap.updatedAt = Date.now();
      return heatmap;
    }, {});
  } catch (err) {
    log("heatmap:error", err);
  }
}

/* ── Feature 10: Smart Suggestions ── */

async function computeSuggestions() {
  const suggestions = [];
  const tabs = await tabsQuery({});
  const now = Date.now();

  // Stale tabs (>3 days)
  const stale = tabs.filter((t) => t.lastAccessed && (now - t.lastAccessed) > 3 * 86400000 && !t.pinned && !t.active);
  if (stale.length >= 3) {
    const message = stale.length === 1
      ? t("suggest_close_stale_single", 3)
      : t("suggest_close_stale_plural", stale.length, 3);
    suggestions.push({ type: "close-stale", message, tabIds: stale.map((t) => t.id) });
  }

  // Duplicate URLs
  const urlMap = new Map();
  for (const t of tabs) {
    const key = normalizeUrl(t.url || t.pendingUrl, "ignoreTracking");
    if (!key) continue;
    if (!urlMap.has(key)) urlMap.set(key, []);
    urlMap.get(key).push(t.id);
  }
  let dupCount = 0;
  const dupIds = [];
  for (const ids of urlMap.values()) {
    if (ids.length > 1) {
      dupCount += ids.length - 1;
      dupIds.push(...ids.slice(1));
    }
  }
  if (dupCount) {
    const message = dupCount === 1
      ? t("suggest_duplicate_single")
      : t("suggest_duplicate_plural", dupCount);
    suggestions.push({ type: "close-duplicates", message, tabIds: dupIds });
  }

  // Domain grouping opportunity
  const domainMap = new Map();
  for (const t of tabs) {
    if (t.groupId >= 0) continue;
    const domain = getDomainFromUrl(t.url || t.pendingUrl, { collapseSubdomains: true });
    if (!domainMap.has(domain)) domainMap.set(domain, []);
    domainMap.get(domain).push(t.id);
  }
  for (const [domain, ids] of domainMap) {
    if (ids.length >= 3) {
      suggestions.push({
        type: "group-domain",
        message: t("suggest_group_domain", ids.length, domain),
        tabIds: ids,
        domain
      });
    }
  }

  // Discardable tabs (>1 hour inactive, not discarded)
  const discardable = tabs.filter((t) => !t.active && !t.discarded && t.lastAccessed && (now - t.lastAccessed) > 3600000);
  if (discardable.length >= 5) {
    suggestions.push({
      type: "discard",
      message: t("suggest_discard", discardable.length),
      tabIds: discardable.map((t) => t.id)
    });
  }

  return suggestions;
}

/* ── Feature 11: Discard Manager ── */

/**
 * Recognises hostnames typical of local development:
 *   - `localhost`, `localhost.localdomain`
 *   - IPv4 literals (`127.0.0.1`, `192.168.1.5`, etc.)
 *   - IPv6 literals (in URL syntax: bracketed `[::1]`, `[fe80::…]`)
 *   - mDNS / bonjour hostnames ending in `.local`
 * Used by the dashboard's "Close localhost / IP tabs" button so dev tabs
 * left over from a long debugging session disappear in one click without
 * touching production tabs.
 */
function isLocalOrIpHost(host) {
  if (!host || typeof host !== "string") return false;
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "localhost.localdomain") return true;
  if (h.endsWith(".local")) return true;
  // IPv4 literal: four 0-255 dotted decimals.
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(h)) {
    return h.split(".").every((n) => Number(n) >= 0 && Number(n) <= 255);
  }
  // IPv6 literal in URL hostname form (URL parses as bracketed; the
  // brackets are stripped from `URL.hostname`, so we test after-the-fact
  // by allowing `:` plus hex. Excludes `:port` on IPv4 cases.)
  if (h.includes(":") && /^[a-f0-9:]+$/.test(h)) return true;
  return false;
}

async function closeLocalAndIpHostTabs() {
  const tabs = await tabsQuery({});
  const toClose = [];
  const skippedPinned = [];
  for (const t of tabs) {
    const url = t.url || t.pendingUrl || "";
    let host = "";
    try { host = new URL(url).hostname; } catch { continue; }
    if (!isLocalOrIpHost(host)) continue;
    if (t.pinned) { skippedPinned.push(t.id); continue; }
    if (t.audible || t.incognito) continue;
    toClose.push(t);
  }
  let closedCount = 0;
  if (toClose.length) {
    const closed = await closeTabsRecorded(toClose, "close-localhost");
    closedCount = closed.length;
    incrementAnalytics("localhostTabsClosed", closedCount);
    logActivity("close-localhost", { closed: closedCount, skippedPinned: skippedPinned.length });
  }
  return { closed: closedCount, skippedPinned: skippedPinned.length };
}

/**
 * Atomic settings restore from an export. Treats unknown keys as benign
 * (stored anyway — future versions may consume them) but only writes if
 * the snapshot is a plain object. After write, refreshes the in-memory
 * cache and re-schedules every alarm so the new settings take effect
 * without requiring a service-worker restart.
 */
async function importSettingsSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return { ok: false, error: "snapshot must be a plain object" };
  }
  try {
    if (JSON.stringify(snapshot).length > 5000000) {
      return { ok: false, error: "snapshot too large" };
    }
  } catch {
    return { ok: false, error: "snapshot is not serializable" };
  }
  try {
    let clean = snapshot;
    let rejected;
    if (typeof sanitizeImportSnapshot === "function") {
      const result = sanitizeImportSnapshot(snapshot) || {};
      clean = result.snapshot;
      rejected = result.rejected;
      if (!clean || typeof clean !== "object" || Array.isArray(clean)) {
        return { ok: false, error: "snapshot rejected", rejected };
      }
    }
    await chrome.storage.local.set(clean);
    await reloadSettings();
    await refreshSchedules();
    return { ok: true, keys: Object.keys(clean).length, rejected };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

async function discardTabs(tabIds) {
  const results = [];
  for (const id of tabIds) {
    try {
      await chrome.tabs.discard(id);
      results.push({ id, ok: true });
    } catch (err) {
      results.push({ id, ok: false, error: String(err) });
    }
  }
  logActivity("discard:bulk", { count: tabIds.length });
  incrementAnalytics("tabsDiscarded", tabIds.length);
  return results;
}

/* ── Smart Hibernate ── */

const HIBERNATE_LOG_KEY = "tabulaHibernateLog";

async function getMemoryPressure() {
  // Read user-configurable thresholds; fall back to legacy single threshold
  // for builds upgraded from before the multi-threshold split.
  const legacy = settingsCache.hibernateMemoryThreshold;
  const thresholds = {
    medium: settingsCache.hibernateMemoryThresholdMedium ?? legacy ?? 60,
    high: settingsCache.hibernateMemoryThresholdHigh ?? Math.min((legacy ?? 75) + 15, 95),
    critical: settingsCache.hibernateMemoryThresholdCritical ?? 90
  };
  try {
    if (chrome.system && chrome.system.memory) {
      const info = await new Promise(r => chrome.system.memory.getInfo(r));
      const usedRatio = 1 - (info.availableCapacity / info.capacity);
      return { level: determinePressureLevel(usedRatio, thresholds), used: usedRatio };
    }
  } catch {}
  const tabs = await tabsQuery({});
  if (tabs.length > 150) return { level: "high", used: null };
  if (tabs.length > 80) return { level: "medium", used: null };
  return { level: "low", used: null };
}

// Bind the pure `hibernationScore` from `hibernate-policy.js` against the
// live `settingsCache`. Kept as a thin wrapper so callers in this file can
// continue using a single-arg form.
function scoreTabForHibernation(tab) {
  return hibernationScore(tab, {
    ageWeight: settingsCache.hibernateAgeWeight,
    domainWeights: settingsCache.hibernateDomainWeights
  });
}

async function hibernationCheck() {
  // MV3 service worker can be terminated and respawned for the alarm tick
  // with a stale (or default-empty) settings cache. Re-read first so the
  // hibernation pass uses the user's current thresholds, not whatever was
  // resident when the worker started.
  await reloadSettings();
  if (!settingsCache.featureSmartHibernate) return;

  const memInfo = await getMemoryPressure();
  if (memInfo.level === "low") return;

  const tabs = await tabsQuery({});
  const minAge = (settingsCache.hibernateMinAgeMinutes || 30) * 60 * 1000;
  const candidates = tabs.filter(t =>
    isWebUrl(t.url || t.pendingUrl) && !t.active && !t.pinned && !t.audible && !t.discarded &&
    t.autoDiscardable !== false &&
    (Date.now() - (t.lastAccessed || 0)) >= minAge
  );
  if (!candidates.length) return;

  const totalCount = computeDiscardCount(memInfo.level, candidates.length, {
    adaptivePercent: settingsCache.hibernateAdaptivePercent
  });
  if (totalCount <= 0) return;

  const stratify = settingsCache.hibernatePerWindowStratify !== false;
  const toDiscard = selectDiscardSet(candidates, totalCount, scoreTabForHibernation, { stratify });

  // Track attempts vs successes vs refusals. chrome.tabs.discard() silently
  // rejects tabs that are protected by Chrome heuristics (favicon updating,
  // notifications recent, WebSocket open, …); treating "I tried 5 and 3
  // succeeded" as the same as "5 discarded" hides the protection rate from
  // the user. Aggregate refusal reason strings so common blockers surface in
  // the activity log.
  const attempted = toDiscard.length;
  const succeeded = [];
  const refusalCounts = {};
  await flushBuffers();
  for (const { tab } of toDiscard) {
    try {
      await chrome.tabs.discard(tab.id);
      succeeded.push({ tabId: tab.id, title: tab.title, url: tab.url, ts: Date.now(), reason: memInfo.level });
    } catch (err) {
      const msg = String((err && err.message) || err).slice(0, 120);
      refusalCounts[msg] = (refusalCounts[msg] || 0) + 1;
    }
  }
  const refused = attempted - succeeded.length;

  if (attempted > 0) {
    incrementAnalytics("tabsHibernated", succeeded.length);
    incrementAnalytics("tabsHibernateAttempted", attempted);
    if (refused > 0) incrementAnalytics("tabsHibernateRefused", refused);
    logActivity("hibernate:auto", {
      attempted,
      succeeded: succeeded.length,
      refused,
      refusals: refused ? refusalCounts : undefined,
      reason: memInfo.level,
      stratified: stratify
    });
  }

  if (succeeded.length) {
    await updateStorageKey(HIBERNATE_LOG_KEY, (cur) => {
      const entries = Array.isArray(cur) ? cur : [];
      entries.push(...succeeded);
      if (entries.length > 100) entries.splice(0, entries.length - 100);
      return entries;
    }, []);
  }

  // User-visible feedback when a critical/high cycle actually frees tabs.
  // Gated on a setting because some users prefer the silent default; we
  // skip "medium" because medium pressure is normal background activity
  // and would notify several times per session.
  if (succeeded.length && settingsCache.hibernateNotifyOnCycle &&
      (memInfo.level === "critical" || memInfo.level === "high")) {
    try {
      chrome.notifications.create(`tabula-hibernate-${Date.now()}`, {
        type: "basic",
        iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
        title: "Tabula Rasa — memory relief",
        message: `Discarded ${succeeded.length} idle tab${succeeded.length === 1 ? "" : "s"} (${memInfo.level} pressure)`,
        silent: true
      });
    } catch (err) {
      // Notifications API may not be available in all contexts; non-fatal.
      console.debug("[hibernate] notification skipped:", err && err.message);
    }
  }
}

function scheduleHibernation(enabled) {
  if (!enabled) { chrome.alarms.clear(HIBERNATE_ALARM); return Promise.resolve(); }
  return ensureAlarm(HIBERNATE_ALARM, 5);
}

/* ── Feature 12: Dependency Graph ── */

const navigationGraph = new Map(); // tabId → { openerTabId, url, children: [] }

function recordNavigation(details) {
  if (!settingsCache.featureDependencyGraph) return;
  const { tabId, sourceTabId, url } = details;
  if (!sourceTabId || sourceTabId < 0) return;
  if (!navigationGraph.has(sourceTabId)) {
    navigationGraph.set(sourceTabId, { children: [] });
  }
  navigationGraph.get(sourceTabId).children.push({ tabId, url, timestamp: Date.now() });
  navigationGraph.set(tabId, { openerTabId: sourceTabId, url, children: [] });
}

function getDependencyGraph() {
  const result = {};
  for (const [tabId, node] of navigationGraph) {
    result[tabId] = { openerTabId: node.openerTabId || null, url: node.url || "", children: node.children || [] };
  }
  return result;
}

/* ── Feature 13: Workspace Profiles ── */

async function getWorkspaces() {
  const data = await chrome.storage.local.get({ [WORKSPACES_KEY]: [] });
  return Array.isArray(data[WORKSPACES_KEY]) ? data[WORKSPACES_KEY] : [];
}

async function saveWorkspace(name) {
  const tabs = await tabsQuery({ currentWindow: true });
  const groups = await tabGroupsQuery({ windowId: tabs[0]?.windowId });
  const groupMap = new Map(groups.map((g) => [g.id, g]));

  const tabData = tabs.filter((t) => isWebUrl(t.url || t.pendingUrl)).map((t) => {
    const g = groupMap.get(t.groupId);
    return {
      url: t.url || t.pendingUrl, title: t.title || "", pinned: !!t.pinned,
      groupTitle: g ? g.title || "" : "", groupColor: g ? g.color || "grey" : ""
    };
  });

  const workspace = { id: String(Date.now()), name, tabs: tabData, savedAt: Date.now() };
  await updateStorageKey(WORKSPACES_KEY, (cur) => {
    const workspaces = Array.isArray(cur) ? cur : [];
    workspaces.unshift(workspace);
    return workspaces.slice(0, 20);
  }, []);
  logActivity("workspace:save", { name, tabCount: tabData.length });
  return workspace;
}

async function restoreWorkspace(workspaceId) {
  const workspaces = await getWorkspaces();
  const ws = workspaces.find((w) => w.id === workspaceId);
  if (!ws || !Array.isArray(ws.tabs) || !ws.tabs.length) return false;
  return withRestoreGuard(() => restoreWorkspaceInner(ws));
}

async function restoreWorkspaceInner(ws) {
  const win = await createWindow({ url: ws.tabs[0].url, focused: true });
  if (!win) return false;
  const windowId = win.id;
  const createdTabs = [];

  if (win.tabs?.[0]) {
    suppressTabs([win.tabs[0].id]);
    createdTabs.push({ info: ws.tabs[0], tab: win.tabs[0] });
    if (ws.tabs[0].pinned) try { await updateTab(win.tabs[0].id, { pinned: true }); } catch {}
  }

  for (let i = 1; i < ws.tabs.length; i++) {
    try {
      const created = await createTab({ windowId, url: ws.tabs[i].url, pinned: !!ws.tabs[i].pinned });
      if (created && created.id) {
        suppressTabs([created.id]);
        createdTabs.push({ info: ws.tabs[i], tab: created });
      }
    } catch {}
  }

  // Group tabs by groupTitle
  const groupBuckets = new Map();
  for (const item of createdTabs) {
    if (!item.info.groupTitle) continue;
    const key = `${item.info.groupTitle}::${item.info.groupColor}`;
    if (!groupBuckets.has(key)) groupBuckets.set(key, { title: item.info.groupTitle, color: item.info.groupColor, tabIds: [] });
    groupBuckets.get(key).tabIds.push(item.tab.id);
  }

  for (const g of groupBuckets.values()) {
    if (!g.tabIds.length) continue;
    try {
      const gid = await groupTabIds({ tabIds: g.tabIds });
      await updateGroup(gid, { title: g.title, color: g.color });
    } catch {}
  }

  logActivity("workspace:restore", { name: ws.name });
  return true;
}

async function deleteWorkspace(workspaceId) {
  await updateStorageKey(WORKSPACES_KEY, (cur) =>
    (Array.isArray(cur) ? cur : []).filter((w) => w.id !== workspaceId), []);
}

/* ── Feature 14: Window Profiles ── */

async function getWindowProfiles() {
  const data = await chrome.storage.local.get({ [WINDOW_PROFILES_KEY]: [] });
  return Array.isArray(data[WINDOW_PROFILES_KEY]) ? data[WINDOW_PROFILES_KEY] : [];
}

async function saveWindowProfile(name) {
  const windows = await new Promise((r) => chrome.windows.getAll({ populate: false }, r));
  const profileWindows = windows.map((w) => ({
    left: w.left, top: w.top, width: w.width, height: w.height, state: w.state
  }));
  const profile = { id: String(Date.now()), name, windows: profileWindows, savedAt: Date.now() };
  await updateStorageKey(WINDOW_PROFILES_KEY, (cur) => {
    const profiles = Array.isArray(cur) ? cur : [];
    profiles.unshift(profile);
    return profiles.slice(0, 10);
  }, []);
  logActivity("windowProfile:save", { name });
  return profile;
}

async function restoreWindowProfile(profileId) {
  const profiles = await getWindowProfiles();
  const profile = profiles.find((p) => p.id === profileId);
  if (!profile) return false;
  const currentWindows = await new Promise((r) => chrome.windows.getAll({ populate: false }, r));

  for (let i = 0; i < profile.windows.length; i++) {
    const pw = profile.windows[i];
    if (i < currentWindows.length) {
      try {
        await new Promise((r) => chrome.windows.update(currentWindows[i].id, {
          left: pw.left, top: pw.top, width: pw.width, height: pw.height, state: pw.state
        }, r));
      } catch {}
    }
  }
  logActivity("windowProfile:restore", { name: profile.name });
  return true;
}

/* ── Feature 15: Predictive Preload ── */

async function recordVisitPattern(url) {
  if (!settingsCache.featurePredictivePreload) return;
  try {
    const normalized = normalizeUrl(url, "ignoreTracking");
    if (!normalized || !isWebUrl(normalized)) return;
    const now = new Date();
    const hour = now.getHours();
    const day = now.getDay();
    const key = `${normalized}::${day}::${hour}`;
    await updateStorageKey(PRELOAD_PATTERNS_KEY, (cur) => {
      const patterns = cur && typeof cur === "object" && !Array.isArray(cur) ? cur : {};
      patterns[key] = (patterns[key] || 0) + 1;
      // Eviction: cap at 2000 entries
      const entries = Object.entries(patterns);
      if (entries.length > 2000) {
        entries.sort((a, b) => a[1] - b[1]);
        return Object.fromEntries(entries.slice(entries.length - 1500));
      }
      return patterns;
    }, {});
  } catch {}
}

async function getPredictedTabs() {
  const now = new Date();
  const hour = now.getHours();
  const day = now.getDay();
  const minConfidence = settingsCache.preloadMinConfidence || 5;
  const maxUrls = settingsCache.preloadMaxUrls || 3;
  const data = await chrome.storage.local.get({ [PRELOAD_PATTERNS_KEY]: {} });
  const patterns = data[PRELOAD_PATTERNS_KEY] || {};
  const suggestions = [];

  for (const [key, count] of Object.entries(patterns)) {
    const parts = key.split("::");
    if (parts.length !== 3) continue;
    const [url, d, h] = parts;
    if (Number(d) === day && Number(h) === hour && count >= minConfidence) {
      const confidence = count >= 10 ? "high" : count >= 5 ? "medium" : "low";
      suggestions.push({ url, count, confidence });
    }
  }
  return suggestions.sort((a, b) => b.count - a.count).slice(0, maxUrls + 2);
}

async function hasAllUrlsPermission() {
  try {
    return !!(await chrome.permissions.contains({ origins: ["<all_urls>"] }));
  } catch {
    return false;
  }
}

async function injectSpeculationRules() {
  if (!settingsCache.featurePredictivePreload) return 0;
  try {
    const state = await new Promise(r => chrome.idle.queryState(5, r));
    if (state !== "idle" && state !== "active") return 0;
    // Injection needs host access; without it executeScript fails silently.
    if (!(await hasAllUrlsPermission())) {
      log("predictivePreload:skipped-no-host-permission");
      return 0;
    }
    const predictions = await getPredictedTabs();
    if (!predictions.length) return 0;

    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab || !isWebUrl(activeTab.url) || activeTab.incognito) return 0;
    // Only same-origin predictions are written into the page DOM; otherwise
    // the page (or its scripts) could read the user's browsing patterns.
    let activeOrigin = "";
    try { activeOrigin = new URL(activeTab.url).origin; } catch { return 0; }
    const sameOrigin = predictions.filter((p) => {
      try { return new URL(p.url).origin === activeOrigin; } catch { return false; }
    });
    if (!sameOrigin.length) return 0;

    const maxUrls = settingsCache.preloadMaxUrls || 3;
    const prerender = sameOrigin.filter(p => p.confidence === "high").map(p => p.url).slice(0, maxUrls);
    const prefetch = sameOrigin.filter(p => p.confidence === "medium").map(p => p.url).slice(0, maxUrls);
    const rules = {};
    if (prerender.length) rules.prerender = [{ source: "list", urls: prerender }];
    if (prefetch.length) rules.prefetch = [{ source: "list", urls: prefetch }];
    if (!rules.prerender && !rules.prefetch) return 0;

    await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      func: (rulesJson) => {
        const existing = document.getElementById("tabula-speculation");
        if (existing) existing.remove();
        const el = document.createElement("script");
        el.type = "speculationrules";
        el.id = "tabula-speculation";
        el.textContent = rulesJson;
        document.head.appendChild(el);
      },
      args: [JSON.stringify(rules)]
    });
    return (prerender.length || 0) + (prefetch.length || 0);
  } catch { return 0; }
}

/* ── Feature 16: AI Tab Clustering ── */

async function aiClusterTabs() {
  const tabs = await tabsQuery({});
  const webTabs = tabs.filter((t) => isWebUrl(t.url || t.pendingUrl));

  // Check if AI API is available (Chrome built-in AI)
  if (typeof self.ai === "undefined" || !self.ai?.languageModel) {
    // Fallback: simple domain-based clustering
    return domainBasedClustering(webTabs);
  }

  try {
    const session = await self.ai.languageModel.create();
    const titles = webTabs.map((t) => `${t.id}: ${t.title || t.url}`).join("\n");
    const prompt = `Group these browser tabs into 3-6 topic clusters. Return JSON: {"clusters":[{"name":"Topic","tabIds":[1,2]}]}\n\n${titles}`;
    const result = await session.prompt(prompt);
    session.destroy();
    const parsed = JSON.parse(result);
    return parsed.clusters || [];
  } catch (err) {
    log("aiClustering:error", err);
    return domainBasedClustering(webTabs);
  }
}

function domainBasedClustering(tabs) {
  const clusters = new Map();
  for (const t of tabs) {
    const domain = getDomainFromUrl(t.url || t.pendingUrl, { collapseSubdomains: true });
    if (!clusters.has(domain)) clusters.set(domain, { name: domain, tabIds: [] });
    clusters.get(domain).tabIds.push(t.id);
  }
  return Array.from(clusters.values()).filter((c) => c.tabIds.length >= 2);
}

/* ── Language Detection ── */

const TAB_LANGUAGE_CACHE_KEY = "tabLanguageCache";

async function detectTabLanguage(tabId) {
  if (!settingsCache.featureLanguageDetection) return null;
  try {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || !isWebUrl(tab.url)) return null;

    // Check cache
    const data = await chrome.storage.local.get({ [TAB_LANGUAGE_CACHE_KEY]: {} });
    const cache = data[TAB_LANGUAGE_CACHE_KEY] || {};
    const cached = cache[tab.url];
    if (cached && (Date.now() - cached.ts) < 7 * 24 * 60 * 60 * 1000) return cached;

    // Try built-in chrome.tabs.detectLanguage
    let lang = null;
    let confidence = 1;
    try {
      lang = await new Promise((resolve, reject) => {
        chrome.tabs.detectLanguage(tabId, result => {
          if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
          else resolve(result);
        });
      });
    } catch {}

    // If undefined, try AI language detector
    if (!lang || lang === "und") {
      if (typeof self.ai !== "undefined" && self.ai?.languageDetector) {
        try {
          const detector = await self.ai.languageDetector.create();
          const text = (tab.title || "") + " " + getDomainFromUrl(tab.url, {});
          const results = await detector.detect(text);
          if (results && results.length) {
            lang = results[0].detectedLanguage;
            confidence = results[0].confidence || 0;
          }
          detector.destroy();
        } catch {}
      }
    }

    if (!lang || lang === "und") return null;

    const entry = { lang, confidence, ts: Date.now() };
    cache[tab.url] = entry;
    const entries = Object.entries(cache);
    if (entries.length > 1000) {
      entries.sort((a, b) => a[1].ts - b[1].ts);
      const trimmed = Object.fromEntries(entries.slice(entries.length - 800));
      await chrome.storage.local.set({ [TAB_LANGUAGE_CACHE_KEY]: trimmed });
    } else {
      await chrome.storage.local.set({ [TAB_LANGUAGE_CACHE_KEY]: cache });
    }
    return entry;
  } catch { return null; }
}

async function detectLanguageBatch(tabIds) {
  const results = {};
  for (const id of tabIds.slice(0, 30)) {
    const result = await detectTabLanguage(id);
    if (result) results[id] = result;
  }
  return results;
}

/* ── Tab Summaries (Summarizer API) ── */

const TAB_SUMMARY_CACHE_KEY = "tabSummaryCache";

async function summarizeTab(tabId) {
  if (!settingsCache.aiEnabled || !settingsCache.featureTabSummaries) return null;
  try {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || !isWebUrl(tab.url)) return null;

    // Check cache
    const data = await chrome.storage.local.get({ [TAB_SUMMARY_CACHE_KEY]: {} });
    const cache = data[TAB_SUMMARY_CACHE_KEY] || {};
    const cached = cache[tab.url];
    if (cached && (Date.now() - cached.ts) < 7 * 24 * 60 * 60 * 1000) return cached.summary;

    // Check Summarizer API
    if (typeof self.ai === "undefined" || !self.ai?.summarizer) return null;

    // Extract page text (requires optional host permission)
    if (!(await hasAllUrlsPermission())) {
      log("tabSummary:skipped-no-host-permission");
      return null;
    }
    let text = "";
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => (document.body?.innerText || "").slice(0, 3000)
      });
      text = results?.[0]?.result || "";
    } catch { return null; }
    if (text.length < 50) return null;

    const session = await self.ai.summarizer.create({ type: "tl;dr", length: "short" });
    const summary = await session.summarize(text);
    session.destroy();
    if (!summary) return null;

    // Cache
    cache[tab.url] = { summary, ts: Date.now() };
    // Evict old entries
    const entries = Object.entries(cache);
    if (entries.length > 500) {
      entries.sort((a, b) => a[1].ts - b[1].ts);
      const trimmed = Object.fromEntries(entries.slice(entries.length - 400));
      await chrome.storage.local.set({ [TAB_SUMMARY_CACHE_KEY]: trimmed });
    } else {
      await chrome.storage.local.set({ [TAB_SUMMARY_CACHE_KEY]: cache });
    }
    return summary;
  } catch { return null; }
}

async function summarizeBatch(tabIds) {
  const results = {};
  for (const id of tabIds.slice(0, 10)) {
    const summary = await summarizeTab(id);
    if (summary) results[id] = summary;
  }
  return results;
}

/* ── AI Intelligence (naming, summary, search) ── */

function aiAvailable() {
  return settingsCache.aiEnabled && typeof self.ai !== "undefined" && !!self.ai?.languageModel;
}

async function aiNameGroup(tabIds) {
  if (!aiAvailable() || !settingsCache.featureAiNaming) return null;
  try {
    const tabs = await Promise.all(tabIds.map(id => chrome.tabs.get(id).catch(() => null)));
    const titles = tabs.filter(Boolean).map(t => t.title || t.url).join(", ");
    if (!titles) return null;
    const session = await self.ai.languageModel.create();
    const result = await session.prompt(`Name this group of browser tabs in 2-3 words. Return only the name, nothing else.\n\nTabs: ${titles}`);
    session.destroy();
    return result.trim().replace(/^["']|["']$/g, "").slice(0, 30);
  } catch { return null; }
}

async function aiSessionSummary(tabs) {
  if (!aiAvailable() || !settingsCache.featureAiSessionSummary) return null;
  try {
    const titles = tabs.map(t => t.title || t.url).slice(0, 50).join(", ");
    if (!titles) return null;
    const session = await self.ai.languageModel.create();
    const result = await session.prompt(`Summarize what this browser session is about in one short sentence (max 80 chars). Return only the summary.\n\nTabs: ${titles}`);
    session.destroy();
    return result.trim().slice(0, 100);
  } catch { return null; }
}

async function aiSemanticSearch(query, tabs) {
  if (!aiAvailable() || !settingsCache.featureAiSearch) return [];
  try {
    const entries = tabs.slice(0, 100).map(t => `${t.id}: ${t.title || t.url}`).join("\n");
    const session = await self.ai.languageModel.create();
    const result = await session.prompt(`Given this search query: "${query}"\n\nWhich of these tabs are relevant? Return ONLY a JSON array of tab IDs, e.g. [1,2,3]. If none match, return [].\n\n${entries}`);
    session.destroy();
    const parsed = JSON.parse(result);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

/* ── Split View Tracking ── */

const SPLIT_PAIR_KEY = "tabulaSplitPairHistory";

async function trackSplitPair(tab) {
  if (!settingsCache.featureSplitView) return;
  if (!tab.splitViewId || tab.splitViewId === chrome.tabs.SPLIT_VIEW_ID_NONE) return;
  try {
    const allTabs = await tabsQuery({ windowId: tab.windowId });
    const splitTabs = allTabs.filter(t => t.splitViewId === tab.splitViewId && t.id !== tab.id);
    if (splitTabs.length !== 1) return;
    const other = splitTabs[0];
    const leftUrl = tab.url || tab.pendingUrl || "";
    const rightUrl = other.url || other.pendingUrl || "";
    if (!leftUrl || !rightUrl) return;
    const pairKey = [leftUrl, rightUrl].sort().join("|||");
    const data = await chrome.storage.local.get({ [SPLIT_PAIR_KEY]: [] });
    const pairs = data[SPLIT_PAIR_KEY] || [];
    const existing = pairs.find(p => [p.left.url, p.right.url].sort().join("|||") === pairKey);
    if (existing) {
      existing.count = (existing.count || 1) + 1;
      existing.ts = Date.now();
    } else {
      pairs.push({
        left: { url: leftUrl, title: tab.title || leftUrl },
        right: { url: rightUrl, title: other.title || rightUrl },
        ts: Date.now(),
        count: 1
      });
    }
    if (pairs.length > 50) pairs.splice(0, pairs.length - 50);
    await chrome.storage.local.set({ [SPLIT_PAIR_KEY]: pairs });
  } catch {}
}

async function getCurrentSplitPair() {
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab || !activeTab.splitViewId || activeTab.splitViewId === chrome.tabs.SPLIT_VIEW_ID_NONE) return null;
    const allTabs = await tabsQuery({ windowId: activeTab.windowId });
    const partner = allTabs.find(t => t.splitViewId === activeTab.splitViewId && t.id !== activeTab.id);
    if (!partner) return null;
    return {
      left: { id: activeTab.id, url: activeTab.url, title: activeTab.title },
      right: { id: partner.id, url: partner.url, title: partner.title }
    };
  } catch { return null; }
}

/* ── Alarm scheduling ── */

// Only (re)create an alarm when missing or its period changed; re-creating on
// every startup/settings change would reset the 24h timer indefinitely.
async function ensureAlarm(name, periodInMinutes) {
  try {
    const existing = await chrome.alarms.get(name);
    if (existing && existing.periodInMinutes === periodInMinutes) return;
    await chrome.alarms.create(name, { periodInMinutes });
  } catch (err) {
    log("alarms:ensure-error", { name, error: err });
  }
}

async function scheduleCloseOldTabs(enabled) {
  if (!enabled) { chrome.alarms.clear(CLOSE_OLD_TABS_ALARM); return; }
  await ensureAlarm(CLOSE_OLD_TABS_ALARM, 1440);
}

async function scheduleOldTabs(enabled) {
  if (!enabled) { chrome.alarms.clear(OLD_TABS_ALARM); return; }
  await ensureAlarm(OLD_TABS_ALARM, 1440);
}

async function scheduleAnalytics(enabled) {
  if (!enabled) { chrome.alarms.clear(ANALYTICS_ALARM); return; }
  await ensureAlarm(ANALYTICS_ALARM, 1440);
}

function scheduleAchievementRefresh() {
  if (achievementRefreshTimer) return;
  achievementRefreshTimer = setTimeout(() => {
    achievementRefreshTimer = null;
    refreshAchievements();
  }, 1000);
}

async function getAchievementContext() {
  if (!chrome.storage || !chrome.storage.local) {
    return { now: Date.now() };
  }
  const data = await chrome.storage.local.get({
    [READING_QUEUE_KEY]: [],
    [SNOOZE_KEY]: [],
    [ANALYTICS_KEY]: {},
    [CLOSED_HISTORY_KEY]: [],
    [SESSIONS_KEY]: []
  });
  return {
    now: Date.now(),
    readingQueue: Array.isArray(data[READING_QUEUE_KEY]) ? data[READING_QUEUE_KEY] : [],
    snoozes: Array.isArray(data[SNOOZE_KEY]) ? data[SNOOZE_KEY] : [],
    analytics: data[ANALYTICS_KEY] || {},
    closedHistory: Array.isArray(data[CLOSED_HISTORY_KEY]) ? data[CLOSED_HISTORY_KEY] : [],
    sessions: Array.isArray(data[SESSIONS_KEY]) ? data[SESSIONS_KEY] : []
  };
}

async function loadAchievementDotIcons() {
  if (achievementDotIcons || achievementDotFallback) return achievementDotIcons;
  try {
    const dotColor = "#dc2626";
    const strokeColor = "#ffffff";
    const icons = {};
    const sizes = [16, 48, 128];
    for (const size of sizes) {
      const url = chrome.runtime.getURL(ACTION_ICON_PATHS[size]);
      const res = await fetch(url);
      const blob = await res.blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(size, size);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0, size, size);
      const radius = Math.max(2, Math.round(size * 0.18));
      const cx = size - radius - Math.round(size * 0.08);
      const cy = radius + Math.round(size * 0.08);
      ctx.beginPath();
      ctx.fillStyle = dotColor;
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1, Math.round(size * 0.04));
      ctx.strokeStyle = strokeColor;
      ctx.stroke();
      const imageData = ctx.getImageData(0, 0, size, size);
      icons[size] = imageData;
    }
    achievementDotIcons = icons;
    return icons;
  } catch (err) {
    achievementDotFallback = true;
    log("achievements:icon-dot-error", err);
    return null;
  }
}

async function setAchievementIndicator(active) {
  if (!chrome.action || !chrome.action.setIcon) return;
  if (!active) {
    chrome.action.setIcon({ path: ACTION_ICON_PATHS });
    if (chrome.action.setBadgeText) chrome.action.setBadgeText({ text: "" });
    return;
  }
  const icons = await loadAchievementDotIcons();
  if (icons) {
    chrome.action.setIcon({ imageData: icons });
    if (chrome.action.setBadgeText) chrome.action.setBadgeText({ text: "" });
    return;
  }
  if (chrome.action.setBadgeBackgroundColor) {
    chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
  }
  if (chrome.action.setBadgeText) {
    chrome.action.setBadgeText({ text: "!" });
  }
}

function getAchievementDisplayName(achievement) {
  if (!achievement) return t("unknown");
  if (typeof t === "function") {
    const localized = t(achievement.nameKey);
    if (localized && localized !== achievement.nameKey) return localized;
  }
  return achievement.name || achievement.id;
}

function getAchievementById(id) {
  return Array.isArray(ACHIEVEMENTS) ? ACHIEVEMENTS.find((a) => a.id === id) : null;
}

async function notifyAchievementUnlocked(ids) {
  if (!ids || !ids.length) return;
  const names = ids.map((id) => getAchievementDisplayName(getAchievementById(id))).filter(Boolean);
  try {
    const p = chrome.runtime.sendMessage({ type: "achievement:unlocked", achievements: names });
    if (p && typeof p.catch === "function") p.catch(() => {});
  } catch {}
  if (!chrome.notifications) return;
  const title = names.length === 1 ? t("achievement_unlocked_title") : t("achievement_unlocked_title_plural", names.length);
  const message = names.length === 1
    ? t("achievement_unlocked_message_single", names[0])
    : t("achievement_unlocked_message_multi", names.length);
  const safeTitle = title === "achievement_unlocked_title" || title === "achievement_unlocked_title_plural"
    ? (names.length === 1 ? "Achievement unlocked" : `${names.length} achievements unlocked`)
    : title;
  const safeMessage = message === "achievement_unlocked_message_single" || message === "achievement_unlocked_message_multi"
    ? (names.length === 1 ? `Achievement unlocked: ${names[0]}` : `${names.length} achievements unlocked`)
    : message;
  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
    title: safeTitle,
    message: safeMessage
  });
}

async function refreshAchievements() {
  if (!Array.isArray(ACHIEVEMENTS)) return;
  try {
    const tabs = await tabsQuery({});
    const context = await getAchievementContext();
    const stats = computeAchievementStats(tabs, context);
    const stored = await getLocal(ACHIEVEMENTS_KEY, { unlocked: {}, updatedAt: 0 });
    const nextState = updateAchievementState(stats, stored);
    const previousUnlocked = stored.unlocked || {};
    const nextUnlocked = nextState.unlocked || {};
    const isFirstRun = !stored.updatedAt;
    const newlyUnlocked = Object.keys(nextUnlocked).filter((id) => !previousUnlocked[id]);

    await setLocal(ACHIEVEMENTS_KEY, nextState);

    if (!newlyUnlocked.length) {
      const pending = await getLocal(ACHIEVEMENTS_PENDING_KEY, []);
      await setAchievementIndicator(Array.isArray(pending) && pending.length > 0);
      return;
    }

    const pending = await getLocal(ACHIEVEMENTS_PENDING_KEY, []);
    const pendingSet = new Set(Array.isArray(pending) ? pending : []);
    for (const id of newlyUnlocked) pendingSet.add(id);
    const nextPending = Array.from(pendingSet);
    await setLocal(ACHIEVEMENTS_PENDING_KEY, nextPending);
    await setAchievementIndicator(nextPending.length > 0);

    if (!isFirstRun) {
      await notifyAchievementUnlocked(newlyUnlocked);
    }
  } catch (err) {
    log("achievements:refresh-error", err);
  }
}

async function refreshSchedules() {
  const closeSettings = getCloseOldTabsSettings();
  await Promise.all([
    scheduleCloseOldTabs(closeSettings.enabled),
    scheduleOldTabs(settingsCache.oldTabsEnabled),
    scheduleSnoozeAlarmIfNeeded(),
    scheduleAnalytics(settingsCache.analyticsEnabled),
    scheduleHibernation(settingsCache.featureSmartHibernate)
  ]);
}

/* ── Event listeners ── */

async function maybePullSyncedSettings() {
  await ready();
  if (settingsCache.featureSettingsSync === true) {
    await pullSyncableSettingsToLocal();
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  if (typeof purgeLegacySyncKeys === "function") {
    Promise.resolve().then(() => purgeLegacySyncKeys()).catch((err) => log("purgeLegacySyncKeys:error", err));
  }
  // Pull synced settings (opt-in via featureSettingsSync) BEFORE re-filling
  // the cache so portable preferences apply immediately.
  await maybePullSyncedSettings();
  await reloadSettings();
  await refreshSchedules();
  await ensureDailySnapshot();
  setupContextMenus();
  scheduleAchievementRefresh();
});

function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "tabula-read-later",
      title: t("context_reading_queue"),
      contexts: ["page", "link"]
    });
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  await ready();
  if (info.menuItemId === "tabula-read-later") {
    const url = info.linkUrl || info.pageUrl || (tab && (tab.url || tab.pendingUrl));
    const title = tab?.title || url;
    if (url) await addToReadingQueue(url, title);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  if (typeof purgeLegacySyncKeys === "function") {
    Promise.resolve().then(() => purgeLegacySyncKeys()).catch((err) => log("purgeLegacySyncKeys:error", err));
  }
  await maybePullSyncedSettings();
  await reloadSettings();
  await refreshSchedules();
  await ensureDailySnapshot();
  scheduleAchievementRefresh();
});

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  // Sync-side mutations (the user changed a setting on another device,
  // Chrome propagated it here): mirror the new values into local so the
  // rest of the extension — which always reads from local — sees them on
  // its next read. We then fall through to the local-side logic below by
  // letting the subsequent `local` change event trigger naturally.
  if (areaName === "sync") {
    await ready();
    if (settingsCache.featureSettingsSync !== true) return;
    const updates = {};
    for (const [key, change] of Object.entries(changes)) {
      if (typeof isSyncableKey === "function" && isSyncableKey(key) && change && "newValue" in change) {
        updates[key] = change.newValue;
      }
    }
    if (Object.keys(updates).length > 0 && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set(updates);
    }
    return;
  }
  if (areaName !== "local") return;
  const watched = [
    "closeOldTabsEnabled", "closeOldTabsDays", "closeOldTabsIncludePinned",
    "closeOldTabsExcludeDomains", "cleanupEnabled", "cleanupDays",
    "cleanupIncludePinned", "cleanupExcludeDomains", "oldTabsEnabled",
    "oldTabsDays", "oldTabsGroupTitle", "oldTabsGroupColor", "oldTabsCollapse",
    "oldTabsDiscard", "oldTabsIncludePinned", "autoGroupEnabled", "autoGroupRules",
    "focusExistingEnabled", "focusExistingMatchMode", "focusExistingIncludePinned",
    "duplicatesAutoCloseEnabled", "duplicatesAutoCloseIncludePinned",
    "duplicatesMatchMode", "analyticsEnabled",
    "featureDomainBudget", "featureReadingQueue", "featureClosedHistory",
    "featureActivityLog", "featurePinnedGuardian", "featureRegexAutoGroup",
    "featureHeatmap", "featureSmartSuggestions", "featureDiscardManager",
    "featureDependencyGraph", "featureWorkspaces", "featureWindowProfiles",
    "featurePredictivePreload", "featureAiClustering",
    "aiEnabled", "featureAiNaming", "featureAiSearch", "featureAiSessionSummary",
    "featureTabSummaries", "featureLanguageDetection", "featureSplitView",
    "featureSmartHibernate", "hibernateMemoryThreshold", "hibernateMinAgeMinutes",
    "preloadMinConfidence", "preloadMaxUrls",
    "domainBudgets", "domainBudgetDefault", "language"
  ];
  if (watched.some((key) => changes[key]) || changes.featureSettingsSync) {
    reloadSettings().then(async () => {
      await refreshSchedules();
      await ensureDailySnapshot();
      setupContextMenus();
    });
  }
});

/**
 * Wraps an alarm handler with two pieces of MV3 hygiene:
 *   1. Refreshes the settings cache before invoking it, because the
 *      service worker may have been killed and respawned for this alarm
 *      with a stale (or empty) cache. Without this, freshly-changed
 *      settings would silently not apply.
 *   2. Times the handler and warns if it crosses a budget. The whole
 *      point of the extension is to be lightweight; a handler that
 *      slips into a 200ms+ pattern is exactly the regression we want
 *      to learn about early.
 */
function wrapAlarmHandler(name, fn, budgetMs = 200) {
  return async () => {
    const start = Date.now();
    try {
      await reloadSettings();
      await fn();
    } catch (err) {
      console.error(`[alarm:${name}] failed`, err);
    } finally {
      const elapsed = Date.now() - start;
      if (elapsed > budgetMs) {
        console.warn(`[alarm:${name}] slow tick: ${elapsed}ms (budget ${budgetMs}ms)`);
        logActivity("perf:slow-alarm", { name, elapsed, budgetMs });
      }
    }
  };
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CLOSE_OLD_TABS_ALARM) wrapAlarmHandler("closeOldTabs", runCloseOldTabs)();
  if (alarm.name === OLD_TABS_ALARM) wrapAlarmHandler("oldTabsGrouping", runOldTabsGrouping)();
  if (alarm.name === SNOOZE_ALARM) wrapAlarmHandler("snooze", restoreDueSnoozes)();
  if (alarm.name === ANALYTICS_ALARM) wrapAlarmHandler("analytics", ensureDailySnapshot)();
  if (alarm.name === HIBERNATE_ALARM) wrapAlarmHandler("hibernate", hibernationCheck, 500)();
});

chrome.tabs.onCreated.addListener(async (tab) => {
  if (!tab || !tab.id) return;
  markRecent(recentlyCreatedTabs, tab.id, 15000);
  cacheTabForClosure(tab);
  await ready();
  enforceDomainBudget(tab).catch((err) => log("domainBudget:error", err));
  recordHeatmapEvent();
  recordVisitPattern(tab.url || tab.pendingUrl || "");
  logActivity("tab:created", { tabId: tab.id, url: tab.url || tab.pendingUrl });
  scheduleSortByDomain();
  scheduleAchievementRefresh();
});

chrome.tabs.onRemoved.addListener(async (tabId, removeInfo) => {
  await ready();
  await recordClosedTab(tabId, removeInfo);
  logActivity("tab:closed", { tabId, windowId: removeInfo.windowId });
  scheduleAchievementRefresh();
});

/* ── Feature 1: Keyboard Shortcuts ── */
function pickBestDuplicate(list) {
  // pinned > active > audible > most recently accessed
  return list.slice().sort((a, b) =>
    (Number(!!b.pinned) - Number(!!a.pinned)) ||
    (Number(!!b.active) - Number(!!a.active)) ||
    (Number(!!b.audible) - Number(!!a.audible)) ||
    ((b.lastAccessed || 0) - (a.lastAccessed || 0)))[0];
}

chrome.commands.onCommand.addListener(async (command) => {
  await ready();
  if (!settingsCache.featureKeyboardShortcuts) return;
  if (command === "close-duplicates") {
    const tabs = await tabsQuery({});
    const groups = new Map();
    for (const t of tabs) {
      const url = t.url || t.pendingUrl;
      if (!url || isSkippableUrl(url)) continue;
      const key = normalizeUrl(url, settingsCache.duplicatesMatchMode);
      if (!key) continue;
      const groupKey = `${t.incognito ? 1 : 0}|${key}`;
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(t);
    }
    const toClose = [];
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const keep = pickBestDuplicate(list);
      for (const t of list) {
        if (t.id === keep.id || t.pinned || t.audible) continue;
        toClose.push(t);
      }
    }
    const closed = toClose.length ? await closeTabsRecorded(toClose, "shortcut-duplicates") : [];
    logActivity("shortcut:closeDuplicates", { closed: closed.length });
  } else if (command === "snooze-tab") {
    await createSnoozeFromTab(settingsCache.snoozeDefaultHours || 24);
  } else if (command === "toggle-dashboard") {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
  } else if (command === "add-to-reading-queue") {
    const tabs = await tabsQuery({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (tab) await addToReadingQueue(tab.url || tab.pendingUrl, tab.title);
  }
});

/* ── Feature 2: Omnibox Tab Search ── */
function xmlEscape(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  await ready();
  if (!settingsCache.featureOmniboxSearch) return;
  const tabs = await tabsQuery({});
  const matches = tabs.filter((tab) => {
    const title = tab.title || "";
    const url = tab.url || tab.pendingUrl || "";
    return fuzzyMatch(text, title) || fuzzyMatch(text, url);
  }).slice(0, 6);

  // Chrome parses the description as XML: escape user-controlled text.
  suggest(matches.map((tab) => ({
    content: String(tab.id),
    description: xmlEscape(`${tab.title || t("untitled")} — ${tab.url || tab.pendingUrl || ""}`)
  })));
});

chrome.omnibox.onInputEntered.addListener(async (text) => {
  await ready();
  if (!settingsCache.featureOmniboxSearch) return;
  const trimmed = String(text || "").trim();
  try {
    let tab = null;
    if (/^\d+$/.test(trimmed)) {
      tab = await chrome.tabs.get(parseInt(trimmed, 10)).catch(() => null);
    }
    if (!tab && trimmed) {
      // Typed text without picking a suggestion: jump to the first match.
      const tabs = await tabsQuery({});
      tab = tabs.find((candidate) =>
        fuzzyMatch(trimmed, candidate.title || "") || fuzzyMatch(trimmed, candidate.url || candidate.pendingUrl || "")) || null;
    }
    if (tab) {
      await chrome.windows.update(tab.windowId, { focused: true });
      await updateTab(tab.id, { active: true });
    }
  } catch {}
});

/* ── Feature 12: Dependency Graph via webNavigation ── */
chrome.webNavigation.onCreatedNavigationTarget.addListener(async (details) => {
  await ready();
  recordNavigation(details);
});

/* ── Debounced tab update handler ── */

const pendingTabUpdates = new Map();
let tabUpdateTimer = null;

async function processPendingTabUpdates() {
  const entries = Array.from(pendingTabUpdates.values());
  pendingTabUpdates.clear();
  tabUpdateTimer = null;

  for (const tab of entries) {
    try {
      if (isSuppressed(tab.id)) continue;
      const focused = await handleFocusExisting(tab);
      if (focused) continue;
      const closed = await handleDuplicateNavigation(tab);
      if (closed) continue;
      await applyAutoGroupRules(tab);
    } catch (err) {
      log("tabUpdate:handler-error", { tabId: tab.id, error: err });
    }
  }
  scheduleSortByDomain();
}

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!tab || !tab.id) return;
  await ready();
  await loadTabInfoCache();
  // Read the previous pinned state BEFORE the cache is overwritten.
  const previous = tabInfoCache.get(tabId);
  const wasPinned = previous ? previous.pinned : undefined;
  cacheTabForClosure(tab);
  checkPinnedGuardian(tabId, changeInfo, tab, wasPinned);
  trackSplitPair(tab);
  if (changeInfo.url) {
    if (isSuppressed(tab.id)) return;
    pendingTabUpdates.set(tabId, tab);
    if (tabUpdateTimer) clearTimeout(tabUpdateTimer);
    tabUpdateTimer = setTimeout(processPendingTabUpdates, 200);
  }
  if (changeInfo.url || changeInfo.title || changeInfo.pinned || changeInfo.groupId != null) {
    scheduleAchievementRefresh();
  }
});

chrome.tabs.onActivated.addListener(async () => {
  await ready();
  if (settingsCache.featurePredictivePreload) {
    setTimeout(() => injectSpeculationRules(), 5000);
  }
});

if (chrome.tabGroups && chrome.tabGroups.onUpdated) {
  chrome.tabGroups.onUpdated.addListener(() => scheduleAchievementRefresh());
}

/* ── Message handler ── */

function handleMessage(message, _sender, sendResponse) {
  if (!message) return;

  if (message.type === "closeOldTabs:run") {
    runCloseOldTabs(message.rule);
    sendResponse({ ok: true });
    return;
  }

  if (message.type === "oldTabs:run") {
    runOldTabsGrouping();
    sendResponse({ ok: true });
    return;
  }

  if (message.type === "autoGroup:applyAll") {
    applyRulesToAllTabs().then(() => sendResponse({ ok: true }), (err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === "tabs:suppress") {
    suppressTabs(message.tabIds, Number(message.ttlMs) || 10000);
    // Extension-driven creation (dashboard restores etc.): keep automation
    // such as domain budget quiet for a few seconds.
    restoreGuardUntil = Math.max(restoreGuardUntil, Date.now() + 3000);
    sendResponse({ ok: true });
    return;
  }

  if (message.type === "tabs:closeLocalAndIpHosts") {
    closeLocalAndIpHostTabs().then((result) => sendResponse({ ok: true, ...result }), (err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  // List saved sessions for the popup picker. Returns trimmed metadata
  // (id, name, count, createdAt) — not the full tab list — to keep the
  // round-trip small when there are many sessions.
  if (message.type === "sessions:list") {
    chrome.storage.local.get([SESSIONS_KEY]).then((data) => {
      const arr = Array.isArray(data[SESSIONS_KEY]) ? data[SESSIONS_KEY] : [];
      const summaries = arr
        .slice()
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .map((s, idx) => ({
          // Older saves don't have an explicit id; fall back to createdAt
          // (good enough as a stable handle since we sort by it anyway).
          id: s.id || s.createdAt || idx,
          name: s.name || "",
          count: Array.isArray(s.tabs) ? s.tabs.length : 0,
          createdAt: s.createdAt || 0
        }));
      sendResponse({ ok: true, sessions: summaries });
    });
    return true;
  }

  // Save the current window-set as a new session (popup uses this so the
  // payload is built in the SW where it's cheap, not in the soon-to-close
  // popup context).
  if (message.type === "sessions:save") {
    (async () => {
      try {
        const [tabs, groups] = await Promise.all([tabsQuery({}), tabGroupsQuery({})]);
        const groupMap = new Map(groups.map((g) => [g.id, g]));
        const saved = tabs
          .filter((t) => !t.incognito && (t.url || t.pendingUrl))
          .map((t) => {
            const g = typeof t.groupId === "number" && t.groupId >= 0 ? groupMap.get(t.groupId) : null;
            return {
              url: t.url || t.pendingUrl,
              title: t.title || "",
              pinned: !!t.pinned,
              groupId: g ? g.id : -1,
              groupTitle: g ? (g.title || "") : "",
              groupColor: g ? (g.color || "grey") : ""
            };
          });
        const session = {
          id: Date.now(),
          name: message.name || `Session ${new Date().toLocaleDateString()}`,
          tabs: saved,
          createdAt: Date.now()
        };
        // Cap at 50 — older saves get evicted FIFO.
        await updateStorageKey(SESSIONS_KEY, (cur) =>
          [session].concat(Array.isArray(cur) ? cur : []).slice(0, 50), []);
        sendResponse({ ok: true, id: session.id, count: session.tabs.length });
      } catch (err) {
        log("sessions:save-error", err);
        sendResponse({ ok: false, reason: "error" });
      }
    })();
    return true;
  }

  // Restore a session by id. Lives in the SW (not the popup) because the
  // popup window dies the moment the user clicks outside it — if we did
  // the restore in the popup, half-created tabs could be orphaned.
  if (message.type === "sessions:restore") {
    (async () => {
      let responded = false;
      const reply = (value) => { if (responded) return; responded = true; try { sendResponse(value); } catch {} };
      try {
        const data = await chrome.storage.local.get([SESSIONS_KEY]);
        const list = Array.isArray(data[SESSIONS_KEY]) ? data[SESSIONS_KEY] : [];
        const target = list.find((s) => (s.id || s.createdAt) === message.id);
        if (!target || !Array.isArray(target.tabs) || target.tabs.length === 0) {
          reply({ ok: false, reason: "not-found-or-empty" });
          return;
        }
        const tabs = target.tabs.filter((t) => t && t.url);
        if (!tabs.length) { reply({ ok: false, reason: "empty" }); return; }
        await withRestoreGuard(async () => {
          const win = await createWindow({ url: tabs[0].url, focused: true });
          if (!win || !win.id) { reply({ ok: false, reason: "window-failed" }); return; }
          const created = [];
          const first = win.tabs && win.tabs[0];
          if (first) {
            suppressTabs([first.id]);
            created.push({ info: tabs[0], tab: first });
            if (tabs[0].pinned) {
              try { await updateTab(first.id, { pinned: true }); } catch (err) { log("sessions:pin-error", err); }
            }
          }
          for (let i = 1; i < tabs.length; i++) {
            try {
              const tab = await createTab({ windowId: win.id, url: tabs[i].url, active: false, pinned: !!tabs[i].pinned });
              if (tab && tab.id) {
                suppressTabs([tab.id]);
                created.push({ info: tabs[i], tab });
              }
            } catch (err) {
              log("sessions:restore-tab-failed", err);
            }
          }
          // Re-create tab groups saved with the session.
          const buckets = new Map();
          for (const item of created) {
            const info = item.info;
            if (typeof info.groupId !== "number" || info.groupId < 0) continue;
            if (!buckets.has(info.groupId)) {
              buckets.set(info.groupId, { title: info.groupTitle || "", color: info.groupColor || "grey", tabIds: [] });
            }
            buckets.get(info.groupId).tabIds.push(item.tab.id);
          }
          for (const group of buckets.values()) {
            try {
              const gid = await groupTabIds({ tabIds: group.tabIds });
              if (gid != null) await updateGroup(gid, { title: group.title, color: group.color });
            } catch (err) {
              log("sessions:group-error", err);
            }
          }
          reply({ ok: true, count: created.length, windowId: win.id });
        });
      } catch (err) {
        log("sessions:restore-error", err);
        reply({ ok: false, reason: "error" });
      }
      // Safety net: never leave the caller waiting.
      reply({ ok: false, reason: "unknown" });
    })();
    return true;
  }

  // Cross-context session writes (dashboard) go through the worker so they
  // share the storage mutex with sessions:save.
  if (message.type === "sessions:put") {
    const session = message.session;
    if (!session || typeof session !== "object" || Array.isArray(session) || session.id == null) {
      sendResponse({ ok: false, error: "invalid session" });
      return;
    }
    updateStorageKey(SESSIONS_KEY, (cur) => {
      const list = (Array.isArray(cur) ? cur : []).filter((s) => !s || s.id !== session.id);
      // No cap: dashboard-saved sessions were never capped, so trimming here
      // would silently delete a user's oldest sessions on their next save.
      return [session].concat(list);
    }, []).then((next) => sendResponse({ ok: true, sessions: next }),
      (err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === "sessions:delete") {
    updateStorageKey(SESSIONS_KEY, (cur) =>
      (Array.isArray(cur) ? cur : []).filter((s) => !s || s.id !== message.id), [])
      .then((next) => sendResponse({ ok: true, sessions: next }),
        (err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === "settings:import") {
    importSettingsSnapshot(message.snapshot).then((res) => sendResponse(res));
    return true;
  }

  if (message.type === "snooze:create") {
    const hours = Math.max(1, Number(message.hours) || 1);
    if (message.scope === "window") {
      createSnoozeFromWindow(hours).then((snooze) => sendResponse({ ok: true, snooze }));
      return true;
    }
    createSnoozeFromTab(hours).then((snooze) => sendResponse({ ok: true, snooze }));
    return true;
  }

  if (message.type === "snooze:restore") {
    getSnoozes().then(async (snoozes) => {
      const target = snoozes.find((item) => item.id === message.id);
      if (!target) { sendResponse({ ok: false }); return; }
      if (restoringSnoozeIds.has(message.id)) { sendResponse({ ok: false, reason: "in-progress" }); return; }
      restoringSnoozeIds.add(message.id);
      try {
        const created = await restoreSnooze(target);
        if (created > 0) {
          await removeSnoozes([message.id]);
          scheduleSnoozeAlarmIfNeeded();
          sendResponse({ ok: true });
        } else {
          log("snooze:restore-nothing-created", { id: message.id });
          sendResponse({ ok: false, reason: "no-tabs-created" });
        }
      } catch (err) {
        log("snooze:restore-error", err);
        sendResponse({ ok: false });
      } finally {
        restoringSnoozeIds.delete(message.id);
      }
    }).catch((err) => {
      log("snooze:restore-error", err);
      try { sendResponse({ ok: false, error: String(err) }); } catch {}
    });
    return true;
  }

  if (message.type === "snooze:delete") {
    removeSnoozes([message.id]).then(() => {
      scheduleSnoozeAlarmIfNeeded();
      sendResponse({ ok: true });
    }).catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === "snooze:list") {
    getSnoozes().then((snoozes) => sendResponse({ ok: true, snoozes }));
    return true;
  }

  if (message.type === "analytics:increment") {
    incrementAnalytics(message.key, message.delta || 1);
    sendResponse({ ok: true });
    return;
  }

  if (message.type === "achievements:clearPending") {
    setLocal(ACHIEVEMENTS_PENDING_KEY, []).then(() => {
      setAchievementIndicator(false);
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message.type === "analytics:snapshot") {
    computeAnalyticsSnapshot()
      .then((snapshot) => upsertAnalyticsHistory(snapshot).then(() => snapshot))
      .then((snapshot) => sendResponse({ ok: true, snapshot }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "analytics:clear") {
    for (const k of Object.keys(analyticsBuffer)) delete analyticsBuffer[k];
    Promise.all([
      updateStorageKey(ANALYTICS_KEY, () => ({}), {}),
      updateStorageKey(ANALYTICS_HISTORY_KEY, () => [], [])
    ]).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }

  /* ── Reading Queue messages ── */
  if (message.type === "readingQueue:add") {
    addToReadingQueue(message.url, message.title).then((item) => sendResponse({ ok: !!item, item }), (err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  if (message.type === "readingQueue:remove") {
    removeFromReadingQueue(message.id).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === "readingQueue:list") {
    getReadingQueue().then((queue) => sendResponse({ ok: true, queue }));
    return true;
  }

  /* ── Closed History messages ── */
  if (message.type === "closedHistory:list") {
    chrome.storage.local.get({ [CLOSED_HISTORY_KEY]: [] }, (data) => {
      sendResponse({ ok: true, history: data[CLOSED_HISTORY_KEY] || [] });
    });
    return true;
  }
  if (message.type === "closedHistory:restore") {
    (async () => {
      try {
        const data = await chrome.storage.local.get({ [CLOSED_HISTORY_KEY]: [] });
        const history = Array.isArray(data[CLOSED_HISTORY_KEY]) ? data[CLOSED_HISTORY_KEY] : [];
        const entry = history.find((h) => h.id === message.id);
        if (entry && entry.url) {
          await withRestoreGuard(async () => {
            const created = await createTab({ url: entry.url });
            if (created && created.id) suppressTabs([created.id]);
          });
          await updateStorageKey(CLOSED_HISTORY_KEY, (cur) =>
            (Array.isArray(cur) ? cur : []).filter((h) => h.id !== message.id), []);
        }
        sendResponse({ ok: true });
      } catch (err) {
        log("closedHistory:restore-error", err);
        sendResponse({ ok: false });
      }
    })();
    return true;
  }
  if (message.type === "closedHistory:clear") {
    updateStorageKey(CLOSED_HISTORY_KEY, () => [], []).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }

  /* ── Activity Log messages ── */
  if (message.type === "activityLog:list") {
    flushActivity().then(() => {
      chrome.storage.local.get({ [ACTIVITY_LOG_KEY]: [] }, (data) => {
        sendResponse({ ok: true, log: data[ACTIVITY_LOG_KEY] || [] });
      });
    });
    return true;
  }
  if (message.type === "activityLog:clear") {
    activityBuffer.length = 0;
    updateStorageKey(ACTIVITY_LOG_KEY, () => [], []).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }

  /* ── Domain Budget messages ── */
  if (message.type === "domainBudget:set") {
    const budgets = { ...settingsCache.domainBudgets };
    if (message.limit > 0) budgets[message.domain] = message.limit;
    else delete budgets[message.domain];
    saveSettings({ domainBudgets: budgets }).then(() => {
      settingsCache.domainBudgets = budgets;
      sendResponse({ ok: true });
    });
    return true;
  }

  /* ── Workspace messages ── */
  if (message.type === "workspace:save") {
    saveWorkspace(message.name).then((ws) => sendResponse({ ok: true, workspace: ws }));
    return true;
  }
  if (message.type === "workspace:restore") {
    restoreWorkspace(message.id).then((ok) => sendResponse({ ok }));
    return true;
  }
  if (message.type === "workspace:list") {
    getWorkspaces().then((workspaces) => sendResponse({ ok: true, workspaces }));
    return true;
  }
  if (message.type === "workspace:delete") {
    deleteWorkspace(message.id).then(() => sendResponse({ ok: true }));
    return true;
  }

  /* ── Window Profile messages ── */
  if (message.type === "windowProfile:save") {
    saveWindowProfile(message.name).then((p) => sendResponse({ ok: true, profile: p }));
    return true;
  }
  if (message.type === "windowProfile:restore") {
    restoreWindowProfile(message.id).then((ok) => sendResponse({ ok }));
    return true;
  }
  if (message.type === "windowProfile:list") {
    getWindowProfiles().then((profiles) => sendResponse({ ok: true, profiles }));
    return true;
  }

  /* ── Discard Manager messages ── */
  if (message.type === "discard:run") {
    discardTabs(message.tabIds || []).then((results) => sendResponse({ ok: true, results }));
    return true;
  }

  /* ── Dependency Graph messages ── */
  if (message.type === "dependencyGraph:get") {
    sendResponse({ ok: true, graph: getDependencyGraph() });
    return;
  }

  /* ── Smart Suggestions messages ── */
  if (message.type === "suggestions:get") {
    computeSuggestions().then((suggestions) => sendResponse({ ok: true, suggestions }));
    return true;
  }

  /* ── Predictive Preload messages ── */
  if (message.type === "predictivePreload:get") {
    getPredictedTabs().then((predictions) => sendResponse({ ok: true, predictions }));
    return true;
  }
  if (message.type === "predictivePreload:clear") {
    chrome.storage.local.set({ [PRELOAD_PATTERNS_KEY]: {} }, () => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === "predictivePreload:inject") {
    injectSpeculationRules().then((injected) => sendResponse({ ok: true, injected }));
    return true;
  }

  /* ── AI messages ── */
  if (message.type === "aiCluster:run") {
    aiClusterTabs().then((clusters) => sendResponse({ ok: true, clusters }));
    return true;
  }
  if (message.type === "aiName:group") {
    aiNameGroup(message.tabIds || []).then(name => sendResponse({ ok: true, name }));
    return true;
  }
  if (message.type === "aiSummary:session") {
    aiSessionSummary(message.tabs || []).then(summary => sendResponse({ ok: true, summary }));
    return true;
  }
  if (message.type === "language:detect") {
    detectLanguageBatch(message.tabIds || []).then(results => sendResponse({ ok: true, results }));
    return true;
  }
  if (message.type === "summarize:batch") {
    summarizeBatch(message.tabIds || []).then(results => sendResponse({ ok: true, results }));
    return true;
  }
  if (message.type === "aiSearch:tabs") {
    aiSemanticSearch(message.query, message.tabs || []).then(tabIds => sendResponse({ ok: true, tabIds }));
    return true;
  }

  /* ── Split View messages ── */
  if (message.type === "splitView:current") {
    getCurrentSplitPair().then(pair => sendResponse({ ok: true, pair }));
    return true;
  }
  if (message.type === "splitView:history") {
    chrome.storage.local.get({ [SPLIT_PAIR_KEY]: [] }, data => {
      sendResponse({ ok: true, pairs: (data[SPLIT_PAIR_KEY] || []).sort((a, b) => b.ts - a.ts) });
    });
    return true;
  }
  if (message.type === "splitView:savePair") {
    getCurrentSplitPair().then(async pair => {
      if (!pair) { sendResponse({ ok: false }); return; }
      const data = await chrome.storage.local.get({ [SPLIT_PAIR_KEY]: [] });
      const pairs = data[SPLIT_PAIR_KEY] || [];
      pairs.push({ left: pair.left, right: pair.right, ts: Date.now(), count: 1 });
      if (pairs.length > 50) pairs.splice(0, pairs.length - 50);
      await chrome.storage.local.set({ [SPLIT_PAIR_KEY]: pairs });
      sendResponse({ ok: true });
    });
    return true;
  }

  /* ── Hibernate messages ── */
  if (message.type === "hibernate:status") {
    getMemoryPressure().then(mem => {
      chrome.storage.local.get({ [HIBERNATE_LOG_KEY]: [] }, data => {
        sendResponse({ ok: true, ...mem, hibernatedCount: (data[HIBERNATE_LOG_KEY] || []).length });
      });
    });
    return true;
  }
  if (message.type === "hibernate:run") {
    hibernationCheck().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === "hibernate:history") {
    chrome.storage.local.get({ [HIBERNATE_LOG_KEY]: [] }, data => {
      sendResponse({ ok: true, history: data[HIBERNATE_LOG_KEY] || [] });
    });
    return true;
  }

  /* ── Heatmap messages ── */
  if (message.type === "heatmap:get") {
    chrome.storage.local.get({ [HEATMAP_KEY]: {} }, (data) => {
      const normalized = normalizeHeatmapData(data[HEATMAP_KEY]);
      const rangeDays = Number(message.rangeDays) || 0;
      const heatmap = rangeDays
        ? aggregateHeatmapByRange(normalized.byDate, rangeDays)
        : aggregateHeatmapByRange(normalized.byDate, 90);
      sendResponse({ ok: true, heatmap });
    });
    return true;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return;
  // Defence in depth: only accept messages from this extension's own contexts.
  if (sender && sender.id !== chrome.runtime.id) return;
  if (settingsLoaded) {
    // Warm worker: dispatch synchronously, exactly like a plain listener.
    try {
      return handleMessage(message, sender, sendResponse);
    } catch (err) {
      log("message:handler-error", err);
      try { sendResponse({ ok: false, error: String((err && err.message) || err) }); } catch {}
      return;
    }
  }
  // Cold wake: settings are still defaults. Wait for them, then dispatch.
  let responded = false;
  const reply = (value) => { responded = true; try { sendResponse(value); } catch {} };
  ready().then(() => {
    let isAsync;
    try {
      isAsync = handleMessage(message, sender, reply);
    } catch (err) {
      log("message:handler-error", err);
      reply({ ok: false, error: String((err && err.message) || err) });
      return;
    }
    if (isAsync !== true && !responded) reply();
  });
  return true;
});

// Warm settings/i18n cache for worker restarts triggered by messages/events.
settingsReady = refreshSettingsCache();
warmTabCache();
