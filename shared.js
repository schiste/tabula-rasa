/* Shared helpers used by all pages and the background service worker */

const LOG_PREFIX = "[Tabula Rasa]";

function log(...args) {
  console.log(LOG_PREFIX, ...args);
}

/* ── Chrome API promise wrappers ── */

function tabsQuery(query) {
  return new Promise((resolve) => chrome.tabs.query(query, resolve));
}

function tabGroupsQuery(query) {
  return new Promise((resolve) => {
    if (!chrome.tabGroups || !chrome.tabGroups.query) {
      resolve([]);
      return;
    }
    chrome.tabGroups.query(query, resolve);
  });
}

function createWindow(options) {
  return new Promise((resolve) => chrome.windows.create(options, resolve));
}

function createTab(options) {
  return new Promise((resolve) => chrome.tabs.create(options, resolve));
}

function updateTab(tabId, options) {
  return new Promise((resolve) => chrome.tabs.update(tabId, options, resolve));
}

function groupTabIds(options) {
  return new Promise((resolve) => chrome.tabs.group(options, resolve));
}

function updateGroup(groupId, options) {
  return new Promise((resolve) => {
    if (!chrome.tabGroups || !chrome.tabGroups.update) {
      resolve(null);
      return;
    }
    chrome.tabGroups.update(groupId, options, resolve);
  });
}

function getLocal(key, fallback) {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.local) {
      resolve(fallback);
      return;
    }
    chrome.storage.local.get({ [key]: fallback }, (data) => resolve(data[key]));
  });
}

function setLocal(key, value) {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.local) {
      resolve();
      return;
    }
    chrome.storage.local.set({ [key]: value }, () => resolve());
  });
}

/* ── URL utilities ── */

const TRACKING_PARAMS = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
  "gclid", "fbclid", "yclid", "mc_cid", "mc_eid"
]);

function isTrackingParam(key) {
  const lower = key.toLowerCase();
  if (lower.startsWith("utm_")) return true;
  return TRACKING_PARAMS.has(lower);
}

/* A hash that looks like client-side routing ("#/x", "#!/x", "#inbox/abc")
 * identifies a distinct page in SPAs (Gmail, Notion, etc.); plain anchors
 * like "#section-2" do not. */
/* Text-fragment directives ("#:~:text=...") are not part of the page
 * identity. Strips everything from ":~:"; a leftover "#" counts as no hash. */
function stripTextFragment(hash) {
  if (!hash) return "";
  const idx = hash.indexOf(":~:");
  const out = idx >= 0 ? hash.slice(0, idx) : hash;
  return out === "#" ? "" : out;
}

function isRoutingHash(hash) {
  hash = stripTextFragment(hash);
  if (!hash || hash === "#") return false;
  return hash.startsWith("#/") || hash.startsWith("#!") || hash.includes("/");
}

/* Modes: "exact" and "ignoreQuery" keep the hash; "ignoreHash" drops it;
 * "ignoreTracking" (default) drops tracking params and plain anchors but
 * keeps routing-style hashes. */
function normalizeUrl(rawUrl, mode) {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;

    if (mode === "ignoreHash" || (mode === "ignoreTracking" && !isRoutingHash(url.hash))) {
      url.hash = "";
    } else if (mode !== "exact") {
      url.hash = stripTextFragment(url.hash);
    }

    if (mode === "ignoreQuery") {
      url.search = "";
    }

    if (mode === "ignoreTracking") {
      const params = new URLSearchParams(url.search);
      const filtered = new URLSearchParams();
      for (const [key, value] of params.entries()) {
        if (isTrackingParam(key)) continue;
        filtered.append(key, value);
      }
      url.search = filtered.toString() ? `?${filtered.toString()}` : "";
    }

    const normalized = `${url.origin}${url.pathname}${url.search}`;
    return normalized.replace(/\/$/, "") + url.hash;
  } catch {
    return null;
  }
}

function isWebUrl(url) {
  return url && (url.startsWith("http://") || url.startsWith("https://"));
}

function isSkippableUrl(url) {
  if (!url) return true;
  return (
    url.startsWith("chrome://") ||
    url.startsWith("chrome-extension://") ||
    url.startsWith("about:")
  );
}

/* ── Domain utilities ── */

const MULTI_PART_TLDS = new Set([
  "co.uk", "com.au", "co.jp", "co.nz", "com.br", "co.in",
  "com.sg", "com.mx", "com.tr", "com.tw", "com.hk", "com.ar", "com.co"
]);

function collapseHostname(hostname) {
  if (!hostname) return typeof t === "function" ? t("unknown") : "(unknown)";
  if (hostname === "localhost") return hostname;
  if (hostname.includes(":")) return hostname; // IPv6 or host:port
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return hostname;

  const parts = hostname.split(".").filter(Boolean);
  if (parts.length <= 2) return hostname;

  const last2 = parts.slice(-2).join(".");
  if (MULTI_PART_TLDS.has(last2)) {
    return parts.slice(-3).join(".");
  }

  const last3 = parts.slice(-3).join(".");
  if (MULTI_PART_TLDS.has(last3)) {
    return parts.slice(-4).join(".");
  }

  return last2;
}

function getDomainFromUrl(url, options = {}) {
  const { collapseSubdomains = true } = options;
  const unknownLabel = typeof t === "function" ? t("unknown") : "(unknown)";
  if (!url) return unknownLabel;
  try {
    const u = new URL(url);
    if (!u.hostname) return u.protocol.replace(":", "");
    return collapseSubdomains ? collapseHostname(u.hostname) : u.hostname;
  } catch {
    const match = String(url).match(/^([a-zA-Z0-9+.-]+):/);
    return match ? match[1] : unknownLabel;
  }
}

function getHostname(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/* ── Date/time ── */

function formatDateTime(ms) {
  const unknownLabel = typeof t === "function" ? t("unknown") : "(unknown)";
  if (!ms) return unknownLabel;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return unknownLabel;
  return d.toLocaleString();
}

/* ── Bucketing ── */

function buildDomainBuckets(tabs, groupsById, options = {}) {
  const domains = new Map();

  for (const tab of tabs) {
    const domain = getDomainFromUrl(tab.url || tab.pendingUrl, options);
    const groupId = typeof tab.groupId === "number" ? tab.groupId : -1;

    if (!domains.has(domain)) {
      domains.set(domain, {
        domain,
        tabs: [],
        groupsMap: new Map(),
        lastAccessedMax: 0
      });
    }

    const domainBucket = domains.get(domain);
    domainBucket.tabs.push(tab);
    if (tab.lastAccessed && tab.lastAccessed > domainBucket.lastAccessedMax) {
      domainBucket.lastAccessedMax = tab.lastAccessed;
    }

    if (!domainBucket.groupsMap.has(groupId)) {
      const group = groupsById.get(groupId);
      domainBucket.groupsMap.set(groupId, {
        groupId,
        groupTitle: group ? group.title || (typeof t === "function" ? t("untitled_group") : "(untitled group)") : (typeof t === "function" ? t("solo_tabs") : "Solo tabs"),
        groupColor: group ? group.color || "grey" : "grey",
        tabs: [],
        lastAccessedMax: 0
      });
    }

    const groupBucket = domainBucket.groupsMap.get(groupId);
    groupBucket.tabs.push(tab);
    if (tab.lastAccessed && tab.lastAccessed > groupBucket.lastAccessedMax) {
      groupBucket.lastAccessedMax = tab.lastAccessed;
    }
  }

  const list = Array.from(domains.values()).map((bucket) => {
    const groups = Array.from(bucket.groupsMap.values());
    groups.sort((a, b) => (a.lastAccessedMax || 0) - (b.lastAccessedMax || 0));
    return {
      domain: bucket.domain,
      tabs: bucket.tabs,
      groups,
      lastAccessedMax: bucket.lastAccessedMax
    };
  });

  list.sort((a, b) => (a.lastAccessedMax || 0) - (b.lastAccessedMax || 0));
  return list;
}

function buildGroupBuckets(tabs, groupsById, options = {}) {
  const groups = new Map();

  for (const tab of tabs) {
    const domain = getDomainFromUrl(tab.url || tab.pendingUrl, options);
    const groupId = typeof tab.groupId === "number" ? tab.groupId : -1;

    if (!groups.has(groupId)) {
      const group = groupsById.get(groupId);
      groups.set(groupId, {
        groupId,
        groupTitle: group ? group.title || (typeof t === "function" ? t("untitled_group") : "(untitled group)") : (typeof t === "function" ? t("solo_tabs") : "Solo tabs"),
        groupColor: group ? group.color || "grey" : "grey",
        tabs: [],
        domainsMap: new Map(),
        lastAccessedMax: 0
      });
    }

    const groupBucket = groups.get(groupId);
    groupBucket.tabs.push(tab);
    if (tab.lastAccessed && tab.lastAccessed > groupBucket.lastAccessedMax) {
      groupBucket.lastAccessedMax = tab.lastAccessed;
    }

    if (!groupBucket.domainsMap.has(domain)) {
      groupBucket.domainsMap.set(domain, {
        domain,
        tabs: [],
        lastAccessedMax: 0
      });
    }

    const domainBucket = groupBucket.domainsMap.get(domain);
    domainBucket.tabs.push(tab);
    if (tab.lastAccessed && tab.lastAccessed > domainBucket.lastAccessedMax) {
      domainBucket.lastAccessedMax = tab.lastAccessed;
    }
  }

  const list = Array.from(groups.values()).map((bucket) => {
    const domains = Array.from(bucket.domainsMap.values());
    domains.sort((a, b) => (a.lastAccessedMax || 0) - (b.lastAccessedMax || 0));
    return {
      groupId: bucket.groupId,
      groupTitle: bucket.groupTitle,
      groupColor: bucket.groupColor,
      tabs: bucket.tabs,
      domains,
      lastAccessedMax: bucket.lastAccessedMax
    };
  });

  list.sort((a, b) => (a.lastAccessedMax || 0) - (b.lastAccessedMax || 0));
  return list;
}

function sortTabsByLastAccessed(tabs) {
  return tabs.slice().sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
}

/* ── DOM helpers ── */

function clearElement(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function createEmptyState(icon, text, hint) {
  const wrapper = document.createElement("div");
  wrapper.className = "empty-state";
  const iconEl = document.createElement("div");
  iconEl.className = "empty-state-icon";
  iconEl.textContent = icon;
  const textEl = document.createElement("div");
  textEl.className = "empty-state-text";
  textEl.textContent = text;
  wrapper.appendChild(iconEl);
  wrapper.appendChild(textEl);
  if (hint) {
    const hintEl = document.createElement("div");
    hintEl.className = "empty-state-hint";
    hintEl.textContent = hint;
    wrapper.appendChild(hintEl);
  }
  return wrapper;
}

function ensureTooltipTitle(el) {
  if (!el || !el.getAttribute) return;
  if (el.hasAttribute("data-i18n-tooltip")) return;
  const tip = el.getAttribute("data-tooltip");
  if (!tip || el.hasAttribute("title")) return;
  el.setAttribute("title", tip);
}

function applyTooltipTitles(root) {
  if (!root || !root.querySelectorAll) return;
  const items = root.querySelectorAll("[data-tooltip]");
  for (let i = 0; i < items.length; i++) {
    ensureTooltipTitle(items[i]);
  }
}

if (typeof document !== "undefined") {
  const tooltipRoot = document.documentElement;
  if (tooltipRoot) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => applyTooltipTitles(document));
    } else {
      applyTooltipTitles(document);
    }
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "attributes") {
          ensureTooltipTitle(mutation.target);
          continue;
        }
        for (const node of mutation.addedNodes) {
          if (!node || node.nodeType !== 1) continue;
          if (node.hasAttribute && node.hasAttribute("data-tooltip")) {
            ensureTooltipTitle(node);
          }
          if (node.querySelectorAll) {
            const tips = node.querySelectorAll("[data-tooltip]");
            for (const tipNode of tips) ensureTooltipTitle(tipNode);
          }
        }
      }
    });
    observer.observe(tooltipRoot, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-tooltip"],
      childList: true
    });
  }
}

/* ── Feature Registry ── */

const FEATURES = [
  { id: "keyboardShortcuts", name: "Keyboard Shortcuts", description: "Cmd/Ctrl shortcuts for close-duplicates, snooze, dashboard, reading queue.", settingsKey: "featureKeyboardShortcuts", tier: "core" },
  { id: "omniboxSearch", name: "Omnibox Tab Search", description: "Type 'tr' in the address bar then search open tabs by title or URL.", settingsKey: "featureOmniboxSearch", tier: "core" },
  { id: "domainBudget", name: "Domain Budget", description: "Set a max number of tabs per domain. Oldest tabs auto-close when exceeded.", settingsKey: "featureDomainBudget", tier: "power" },
  { id: "readingQueue", name: "Reading Queue", description: "Right-click any tab to add it to a local reading queue for later.", settingsKey: "featureReadingQueue", tier: "core" },
  { id: "closedHistory", name: "Closed Tab History", description: "Track recently closed tabs and quickly restore them.", settingsKey: "featureClosedHistory", tier: "core" },
  { id: "activityLog", name: "Activity Log", description: "Timestamped log of tab events: open, close, group, snooze, discard.", settingsKey: "featureActivityLog", tier: "power" },
  { id: "pinnedGuardian", name: "Pinned Tab Guardian", description: "Detect accidental unpins and offer to re-pin the tab.", settingsKey: "featurePinnedGuardian", tier: "power" },
  { id: "regexAutoGroup", name: "Regex Auto-Group", description: "Use regex patterns in auto-group rules for flexible matching.", settingsKey: "featureRegexAutoGroup", tier: "power" },
  { id: "heatmap", name: "Tab Heatmap", description: "Visual 7×24 heatmap of tab activity by day and hour.", settingsKey: "featureHeatmap", tier: "power" },
  { id: "smartSuggestions", name: "Smart Suggestions", description: "Actionable suggestions to close stale tabs, group similar domains, etc.", settingsKey: "featureSmartSuggestions", tier: "power" },
  { id: "discardManager", name: "Discard Manager", description: "Bulk discard or undiscard tabs to free memory.", settingsKey: "featureDiscardManager", tier: "core" },
  { id: "dependencyGraph", name: "Dependency Graph", description: "Track parent→child navigation chains between tabs.", settingsKey: "featureDependencyGraph", tier: "cutting-edge" },
  { id: "workspaces", name: "Workspace Profiles", description: "Save and restore named sets of tabs as workspace profiles.", settingsKey: "featureWorkspaces", tier: "power" },
  { id: "windowProfiles", name: "Window Profiles", description: "Save and restore window positions and sizes.", settingsKey: "featureWindowProfiles", tier: "cutting-edge" },
  { id: "predictivePreload", name: "Predictive Preload", description: "Suggest frequently visited tabs based on time-of-day patterns.", settingsKey: "featurePredictivePreload", tier: "cutting-edge" },
  { id: "aiClustering", name: "AI Tab Clustering", description: "Use on-device AI to cluster tabs by topic (requires Chrome AI APIs).", settingsKey: "featureAiClustering", tier: "cutting-edge" }
];

function getFeature(id) {
  return FEATURES.find((f) => f.id === id) || null;
}

function fuzzyMatch(query, text) {
  if (!query || !text) return false;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (t.includes(q)) return true;
  let qi = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi++;
  }
  return qi === q.length;
}

/* CommonJS export for Node-based tests; inert in browsers and workers. */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    TRACKING_PARAMS,
    MULTI_PART_TLDS,
    isTrackingParam,
    isRoutingHash,
    normalizeUrl,
    isWebUrl,
    isSkippableUrl,
    collapseHostname,
    getDomainFromUrl,
    getHostname,
    formatDateTime,
    buildDomainBuckets,
    buildGroupBuckets,
    sortTabsByLastAccessed,
    getFeature,
    fuzzyMatch
  };
}
