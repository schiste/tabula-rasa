const FALLBACK_GLOBE_URL = chrome.runtime.getURL("icons/globe.svg");
const EXTENSION_ORIGIN = chrome.runtime.getURL("");

const ICONS = {
  focus: `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"></circle>
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"></circle>
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
    </svg>
  `,
  close: `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M18 6L6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
    </svg>
  `,
  group: `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 6h6l2 2h10v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path>
      <path d="M12 11v4M10 13h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
    </svg>
  `
};

let currentGroups = [];
let currentDomains = [];
let currentTabs = [];
let allTabs = [];
let allGroups = [];
let groupsById = new Map();
let availableGroups = [];
let selectedGroupIds = new Set();
let selectedTabIds = new Set();
let lastClickedTabId = null;
let refreshTimer = null;
let settings = { ...SETTINGS_DEFAULTS };
let openGroupMenu = null;
let openGroupMenuAnchor = null;
// Per-URL annotation maps loaded once at startup, persisted on every
// edit. Same shape as `chrome.storage.local`'s `tabulaTags` /
// `tabulaNotes` keys (see `tab-annotations.js`). The UI reads these
// synchronously while rendering rows, so they MUST be filled before
// the first call to `loadData()`.
let tabTagsMap = {};
let tabNotesMap = {};
// Active tag-filter set (toolbar chip selection). Empty = no filter.
let activeTagFilter = [];

async function loadTabAnnotations() {
  return new Promise((resolve) => {
    if (!chrome.storage || !chrome.storage.local) { resolve(); return; }
    const keys = (typeof TAB_ANNOTATIONS_KEYS !== "undefined")
      ? TAB_ANNOTATIONS_KEYS
      : { tags: "tabulaTags", notes: "tabulaNotes" };
    chrome.storage.local.get([keys.tags, keys.notes], (data) => {
      tabTagsMap = (data && data[keys.tags] && typeof data[keys.tags] === "object") ? data[keys.tags] : {};
      tabNotesMap = (data && data[keys.notes] && typeof data[keys.notes] === "object") ? data[keys.notes] : {};
      resolve();
    });
  });
}

/** Persist current tabTagsMap. Best-effort; failures only log. */
function persistTabTags() {
  if (!chrome.storage || !chrome.storage.local) return;
  const key = (typeof TAB_ANNOTATIONS_KEYS !== "undefined") ? TAB_ANNOTATIONS_KEYS.tags : "tabulaTags";
  chrome.storage.local.set({ [key]: tabTagsMap });
}

function persistTabNotes() {
  if (!chrome.storage || !chrome.storage.local) return;
  const key = (typeof TAB_ANNOTATIONS_KEYS !== "undefined") ? TAB_ANNOTATIONS_KEYS.notes : "tabulaNotes";
  chrome.storage.local.set({ [key]: tabNotesMap });
}

const bucketList = document.getElementById("bucket-list");
const scopeSelect = document.getElementById("scope-select");
const refreshButton = document.getElementById("refresh");
const searchInput = document.getElementById("search-input");
const minTabsInput = document.getElementById("min-tabs-input");
const filterPinnedSelect = document.getElementById("filter-pinned");
const filterAgeInput = document.getElementById("filter-age-days");
const collapseToggle = document.getElementById("collapse-toggle");
const viewModeSelect = document.getElementById("view-mode");
const sortSelect = document.getElementById("sort-select");
const groupFilter = document.getElementById("group-filter");
const groupSummary = document.getElementById("group-summary");
const groupListEl = document.getElementById("group-list");
const activeFilters = document.getElementById("active-filters");
// Session & duplicate elements live in settings.html, not dashboard.html.
// Kept as null so guarded references remain safe.
const sessionNameInput = null;
const saveSessionButton = null;
const sessionList = null;
const dupIncludePinnedToggle = null;
const dupCloseNewestButton = null;
const dupCloseOldestButton = null;
const dupList = null;
const undoToast = document.getElementById("undo-toast");
const undoText = document.getElementById("undo-text");
const undoButton = document.getElementById("undo-button");
const undoDismissButton = document.getElementById("undo-dismiss");
const achievementToast = document.getElementById("achievement-toast");
const achievementText = document.getElementById("achievement-text");
const achievementViewBtn = document.getElementById("achievement-view");
const achievementDismissButton = document.getElementById("achievement-dismiss");

let achievementToastTimer = null;

const STORAGE_KEYS = { sessions: "tabOrganizerSessions" };

function getCurrentWindowId() {
  return new Promise((resolve) => {
    chrome.windows.getCurrent({}, (win) => resolve(win.id));
  });
}

/** Promise wrapper for runtime.sendMessage that swallows lastError. */
function sendMessageAsync(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (res) => {
        void chrome.runtime.lastError;
        resolve(res);
      });
    } catch {
      resolve(undefined);
    }
  });
}

function trackAnalytics(key, delta = 1) {
  if (!chrome.runtime || !chrome.runtime.sendMessage) return;
  chrome.runtime.sendMessage({ type: "analytics:increment", key, delta }, () => { void chrome.runtime.lastError; });
}

function suppressAutoRules(tabIds) {
  if (!chrome.runtime || !chrome.runtime.sendMessage) return;
  const ids = (tabIds || []).filter(Boolean);
  if (!ids.length) return;
  chrome.runtime.sendMessage({ type: "tabs:suppress", tabIds: ids }, () => { void chrome.runtime.lastError; });
}

/** Strict CSP-aware predicate: only `data:` URIs and our own extension's
 * URLs are loadable under `img-src 'self' data:`. Remote (http/https)
 * favicons are blocked by Chrome before the request fires; previously the
 * code accepted them and quietly produced "blocked by CSP" console spam. */
function isSafeIconUrl(url) {
  if (!url) return false;
  return (
    url.startsWith("data:") ||
    url.startsWith("chrome-extension://") ||
    url.startsWith(EXTENSION_ORIGIN)
  );
}

/** Returns a CSP-safe URL for a tab's favicon, sourced from Chrome's
 * already-cached favicon store (no new network requests, no remote URLs
 * leak into the page). The returned URL looks like
 * `chrome-extension://<id>/_favicon/?pageUrl=…&size=32` which is `'self'`
 * under our img-src CSP. Requires `"favicon"` in `manifest.permissions`
 * and an entry under `web_accessible_resources` for `_favicon/*`.
 *
 * If `tab` has no usable URL (e.g. chrome:// or empty), returns null so
 * callers fall back to `icons/globe.svg`. */
function faviconUrlForTab(tab, size = 32) {
  if (!tab) return null;
  // Direct chrome.runtime.getURL() URLs (rare; e.g. extension dashboards)
  // and data: favicons are already CSP-safe — pass them through.
  if (isSafeIconUrl(tab.favIconUrl)) return tab.favIconUrl;
  const pageUrl = tab.url || tab.pendingUrl;
  if (!pageUrl) return null;
  // chrome:// and other internal pages don't have favicons in the cache.
  if (!/^https?:/i.test(pageUrl)) return null;
  const url = new URL(chrome.runtime.getURL("/_favicon/"));
  url.searchParams.set("pageUrl", pageUrl);
  url.searchParams.set("size", String(size));
  return url.toString();
}

/** CSP-safe-URL guard for `setImageWithFallback`. Returns true if the URL
 * is acceptable under our `img-src 'self' data:` policy, false (and logs
 * loudly) otherwise. We log instead of throw so a bad URL degrades to a
 * skip-and-fall-through rather than breaking the whole dashboard render.
 *
 * `new Error("…")` is intentional: it captures the call stack of whoever
 * passed the offending URL, which is the bit you actually need to fix the
 * regression. Without it the console.error names this file, not the
 * caller, and you spend ten minutes finding the caller. */
function assertCSPSafeImageURL(url, source) {
  if (typeof url !== "string") return false;
  if (/^https?:\/\//i.test(url)) {
    console.error(
      `[setImageWithFallback] Refused remote URL (CSP would block): ${url}`
        + (source ? ` (source: ${source})` : ""),
      new Error("offending URL passed by caller")
    );
    return false;
  }
  return true;
}

function setImageWithFallback(img, urls, sources) {
  const queue = [];
  const labels = [];

  urls.forEach((url, index) => {
    if (!url) return;
    const source = sources[index] || "fallback";
    if (!assertCSPSafeImageURL(url, source)) return;
    queue.push(url);
    labels.push(source);
  });

  let currentIndex = 0;

  const tryNext = () => {
    if (currentIndex >= queue.length) return;
    img.dataset.faviconSource = labels[currentIndex];
    img.src = queue[currentIndex];
    currentIndex += 1;
  };

  img.addEventListener("error", () => {
    tryNext();
  });
  tryNext();
}

function updateSetting(key, value) {
  settings[key] = value;
  saveSettings({ [key]: value });
}

function normalizeSettings() {
  if (!settings.viewMode) {
    if (settings.groupByGroup && settings.groupByDomain) {
      settings.viewMode = "group-domain";
    } else if (settings.groupByGroup) {
      settings.viewMode = "group";
    } else if (settings.groupByDomain) {
      settings.viewMode = "domain";
    } else {
      settings.viewMode = "flat";
    }
    saveSettings({ viewMode: settings.viewMode });
  }
}

function applySettingsToUI() {
  if (scopeSelect) scopeSelect.value = settings.scope;
  if (searchInput) searchInput.value = settings.search;
  if (minTabsInput) minTabsInput.value = String(settings.minTabs);
  if (collapseToggle) collapseToggle.checked = !settings.collapseSubdomains;
  if (viewModeSelect) viewModeSelect.value = settings.viewMode;
  if (sortSelect) sortSelect.value = settings.sortMode;
  if (filterPinnedSelect) filterPinnedSelect.value = settings.filterPinned;
  if (filterAgeInput) filterAgeInput.value = String(settings.filterAgeDays);
  if (dupIncludePinnedToggle) dupIncludePinnedToggle.checked = settings.duplicatesIncludePinned;
}

function buildAvailableGroups(groups) {
  const list = groups.map((group) => ({
    id: group.id,
    title: group.title || t("untitled_group"),
    color: group.color || "grey",
    isSolo: false
  }));

  list.sort((a, b) => a.title.localeCompare(b.title));
  list.unshift({
    id: -1,
    title: t("solo_tabs"),
    color: "grey",
    isSolo: true
  });

  return list;
}

function ensureGroupSelection() {
  const availableIds = new Set(availableGroups.map((group) => group.id));
  const stored = Array.isArray(settings.groupSelection)
    ? new Set(settings.groupSelection)
    : null;

  if (!stored || stored.size === 0) {
    selectedGroupIds = new Set(availableIds);
    updateSetting("groupSelection", Array.from(selectedGroupIds));
    return;
  }

  selectedGroupIds = new Set(
    Array.from(stored).filter((id) => availableIds.has(id))
  );

  if (selectedGroupIds.size === 0) {
    selectedGroupIds = new Set(availableIds);
  }

  updateSetting("groupSelection", Array.from(selectedGroupIds));
}

function updateGroupSummary() {
  const total = availableGroups.length;
  const selected = selectedGroupIds.size;
  groupSummary.textContent =
    selected === total ? t("groups_all") : t("groups_count", selected, total);
}

function getGroupDisplayName(group) {
  return group && group.title ? group.title : t("untitled_group");
}

function getSortedGroups() {
  return allGroups
    .slice()
    .sort((a, b) => getGroupDisplayName(a).localeCompare(getGroupDisplayName(b)));
}

function closeGroupMenu() {
  if (!openGroupMenu) return false;
  openGroupMenu.remove();
  openGroupMenu = null;
  openGroupMenuAnchor = null;
  return true;
}

function applyIconButton(button, { icon, label, tooltip, ui }) {
  if (!button) return;
  button.classList.add("icon-btn");
  button.innerHTML = ICONS[icon] || "";
  if (label) button.setAttribute("aria-label", label);
  const tip = tooltip || label;
  if (tip) button.setAttribute("data-tooltip", tip);
  if (ui) button.dataset.ui = ui;
}

function ungroupTabIds(tabIds) {
  return new Promise((resolve) => {
    if (!tabIds || !tabIds.length) {
      resolve();
      return;
    }
    chrome.tabs.ungroup(tabIds, () => resolve());
  });
}

function normalizeTargetTabs(target) {
  if (Array.isArray(target)) return target.filter(Boolean);
  if (target) return [target];
  return [];
}

function getTabIdsFromTabs(tabs) {
  return tabs.map((tab) => tab && tab.id).filter(Boolean);
}

function getUniformGroupId(tabs) {
  if (!tabs.length) return null;
  const ids = new Set(
    tabs.map((tab) => (typeof tab.groupId === "number" ? tab.groupId : -1))
  );
  if (ids.size !== 1) return null;
  const only = Array.from(ids)[0];
  return only >= 0 ? only : null;
}

function getTargetWindowIdForGroup(groupId, tabs) {
  const group = groupsById.get(groupId) || allGroups.find((g) => g.id === groupId);
  if (group && typeof group.windowId === "number") return group.windowId;
  const first = tabs.find((tab) => typeof tab.windowId === "number");
  return first ? first.windowId : null;
}

function moveTabsToWindow(tabIds, windowId) {
  return new Promise((resolve) => {
    if (!tabIds.length || typeof windowId !== "number") {
      resolve();
      return;
    }
    chrome.tabs.move(tabIds, { windowId, index: -1 }, () => resolve());
  });
}

async function addTabsToGroup(target, groupId) {
  const tabs = normalizeTargetTabs(target);
  const tabIds = getTabIdsFromTabs(tabs);
  if (!tabIds.length || !Number.isFinite(groupId)) return;
  try {
    const targetWindowId = getTargetWindowIdForGroup(groupId, tabs);
    if (typeof targetWindowId === "number") {
      const toMove = tabs
        .filter((tab) => typeof tab.windowId === "number" && tab.windowId !== targetWindowId)
        .map((tab) => tab.id)
        .filter(Boolean);
      if (toMove.length) await moveTabsToWindow(toMove, targetWindowId);
    }
    await groupTabIds({ groupId, tabIds });
    loadData();
  } catch (err) {
    log("tab:group-add-error", err);
  }
}

async function createGroupForTabs(target, title) {
  const tabs = normalizeTargetTabs(target);
  const tabIds = getTabIdsFromTabs(tabs);
  if (!tabIds.length) return;
  try {
    const targetWindowId = tabs.find((tab) => typeof tab.windowId === "number")?.windowId;
    if (typeof targetWindowId === "number") {
      const toMove = tabs
        .filter((tab) => typeof tab.windowId === "number" && tab.windowId !== targetWindowId)
        .map((tab) => tab.id)
        .filter(Boolean);
      if (toMove.length) await moveTabsToWindow(toMove, targetWindowId);
    }
    const groupId = await groupTabIds({ tabIds });
    await updateGroup(groupId, { title: title || t("default_group_title") });
    loadData();
  } catch (err) {
    log("tab:group-create-error", err);
  }
}

async function removeTabsFromGroup(target) {
  const tabs = normalizeTargetTabs(target);
  const tabIds = tabs
    .filter((tab) => typeof tab.groupId === "number" && tab.groupId >= 0)
    .map((tab) => tab.id)
    .filter(Boolean);
  if (!tabIds.length) return;
  try {
    await ungroupTabIds(tabIds);
    loadData();
  } catch (err) {
    log("tab:group-remove-error", err);
  }
}

function buildGroupMenu(target) {
  const menu = document.createElement("div");
  menu.className = "tab-group-menu";
  menu.dataset.ui = "tab-group-menu";
  menu.addEventListener("click", (event) => event.stopPropagation());
  menu.addEventListener("mousedown", (event) => event.stopPropagation());

  const existingSection = document.createElement("div");
  existingSection.className = "tab-group-section";

  const existingLabel = document.createElement("div");
  existingLabel.className = "tab-group-label";
  existingLabel.textContent = t("label_existing_group");

  const existingRow = document.createElement("div");
  existingRow.className = "tab-group-row";

  const select = document.createElement("select");
  select.className = "tab-group-select";
  select.dataset.ui = "tab-group-select";
  select.setAttribute("aria-label", t("label_existing_group"));

  const groups = getSortedGroups();
  const targetTabs = normalizeTargetTabs(target);
  const groupedTabs = targetTabs.filter(
    (tab) => typeof tab.groupId === "number" && tab.groupId >= 0
  );
  const uniformGroupId = getUniformGroupId(targetTabs);
  if (!groups.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = t("opt_no_groups");
    option.disabled = true;
    option.selected = true;
    select.appendChild(option);
    select.disabled = true;
  } else {
    for (const group of groups) {
      const option = document.createElement("option");
      option.value = String(group.id);
      option.textContent = getGroupDisplayName(group);
      if (uniformGroupId === group.id) {
        option.selected = true;
      }
      select.appendChild(option);
    }
  }

  const addBtn = document.createElement("button");
  addBtn.className = "tab-group-action";
  addBtn.textContent = t("btn_add_group");
  addBtn.dataset.ui = "tab-group-apply";
  addBtn.disabled = groups.length === 0;
  addBtn.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const groupId = Number(select.value);
    if (!Number.isFinite(groupId)) return;
    closeGroupMenu();
    await addTabsToGroup(targetTabs, groupId);
  });

  existingRow.appendChild(select);
  existingRow.appendChild(addBtn);
  existingSection.appendChild(existingLabel);
  existingSection.appendChild(existingRow);

  const divider = document.createElement("div");
  divider.className = "tab-group-divider";

  const newSection = document.createElement("div");
  newSection.className = "tab-group-section";

  const newLabel = document.createElement("div");
  newLabel.className = "tab-group-label";
  newLabel.textContent = t("label_new_group");

  const newRow = document.createElement("div");
  newRow.className = "tab-group-row";

  const input = document.createElement("input");
  input.type = "text";
  input.className = "tab-group-input";
  input.placeholder = t("placeholder_new_group");
  input.setAttribute("aria-label", t("label_new_group"));

  const createBtn = document.createElement("button");
  createBtn.className = "tab-group-action";
  createBtn.textContent = t("btn_create_group");
  createBtn.dataset.ui = "tab-group-create";
  createBtn.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const title = input.value.trim();
    if (!title) {
      input.focus();
      return;
    }
    closeGroupMenu();
    await createGroupForTabs(targetTabs, title);
  });

  input.addEventListener("keydown", async (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    const title = input.value.trim();
    if (!title) return;
    closeGroupMenu();
    await createGroupForTabs(targetTabs, title);
  });

  newRow.appendChild(input);
  newRow.appendChild(createBtn);
  newSection.appendChild(newLabel);
  newSection.appendChild(newRow);

  const removeDivider = document.createElement("div");
  removeDivider.className = "tab-group-divider";

  const removeSection = document.createElement("div");
  removeSection.className = "tab-group-section";

  const removeLabel = document.createElement("div");
  removeLabel.className = "tab-group-label";
  removeLabel.textContent = t("label_remove_from_group");

  const removeRow = document.createElement("div");
  removeRow.className = "tab-group-row";

  const removeBtn = document.createElement("button");
  removeBtn.className = "tab-group-action";
  removeBtn.textContent = t("btn_remove");
  removeBtn.dataset.ui = "tab-group-remove";
  removeBtn.disabled = groupedTabs.length === 0;
  removeBtn.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeGroupMenu();
    await removeTabsFromGroup(groupedTabs);
  });

  removeRow.appendChild(removeBtn);
  removeSection.appendChild(removeLabel);
  removeSection.appendChild(removeRow);

  menu.appendChild(existingSection);
  menu.appendChild(divider);
  menu.appendChild(newSection);
  menu.appendChild(removeDivider);
  menu.appendChild(removeSection);

  return menu;
}

function toggleGroupMenu(target, anchor) {
  if (!anchor) return;
  if (openGroupMenu && openGroupMenuAnchor === anchor) {
    closeGroupMenu();
    return;
  }
  closeGroupMenu();
  const menu = buildGroupMenu(target);
  const container = anchor.closest(".tab-actions, .bucket-actions") || anchor.parentElement;
  if (!container) return;
  openGroupMenu = menu;
  openGroupMenuAnchor = anchor;
  container.appendChild(menu);
}

function setupGroupButton(button, target, ui = "tab-group-add") {
  if (!button) return;
  button.classList.add("tab-group-add");
  applyIconButton(button, {
    icon: "group",
    label: t("btn_add_to_group"),
    tooltip: t("tooltip_add_to_group"),
    ui
  });
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleGroupMenu(target, button);
  });
}

function renderGroupFilter() {
  clearElement(groupListEl);

  for (const group of availableGroups) {
    const label = document.createElement("label");
    label.className = "dropdown-item";
    label.dataset.ui = "group-filter-item";
    label.dataset.groupId = String(group.id);

    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = selectedGroupIds.has(group.id);
    input.dataset.ui = "group-filter-checkbox";
    input.addEventListener("change", () => {
      if (input.checked) {
        selectedGroupIds.add(group.id);
      } else {
        selectedGroupIds.delete(group.id);
      }
      updateSetting("groupSelection", Array.from(selectedGroupIds));
      updateGroupSummary();
      rebuildBucketsFromFilters();
    });

    const text = document.createElement("span");
    text.textContent = group.title;

    if (!group.isSolo) {
      const dot = document.createElement("span");
      dot.className = "group-color-dot";
      dot.style.background = group.color;
      label.appendChild(dot);
    }

    label.appendChild(input);
    label.appendChild(text);
    groupListEl.appendChild(label);
  }

  updateGroupSummary();
}

function getGroupId(tab) {
  return typeof tab.groupId === "number" ? tab.groupId : -1;
}

function getTabCount(item) {
  if (item.tabsFiltered) return item.tabsFiltered.length;
  if (item.groupTotalTabs != null) return item.groupTotalTabs;
  return 0;
}

function sortByMode(items, mode, getName, getLastAccess) {
  const list = items.slice();
  if (mode === "az") {
    list.sort((a, b) => getName(a).localeCompare(getName(b)));
    return list;
  }
  if (mode === "za") {
    list.sort((a, b) => getName(b).localeCompare(getName(a)));
    return list;
  }
  if (mode === "tabsDesc") {
    list.sort((a, b) => getTabCount(b) - getTabCount(a));
    return list;
  }
  if (mode === "tabsAsc") {
    list.sort((a, b) => getTabCount(a) - getTabCount(b));
    return list;
  }
  if (mode === "lastAccessDesc") {
    list.sort((a, b) => (getLastAccess(b) || 0) - (getLastAccess(a) || 0));
    return list;
  }
  list.sort((a, b) => (getLastAccess(a) || 0) - (getLastAccess(b) || 0));
  return list;
}

function sortTabsByMode(tabs, mode) {
  if (mode === "az" || mode === "za") {
    const list = tabs.slice().sort((a, b) => {
      const aTitle = (a.title || "").toLowerCase();
      const bTitle = (b.title || "").toLowerCase();
      return aTitle.localeCompare(bTitle);
    });
    return mode === "za" ? list.reverse() : list;
  }
  if (mode === "lastAccessDesc") {
    return tabs.slice().sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  }
  return tabs.slice().sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
}

function passesPinnedFilter(tab) {
  const mode = filterPinnedSelect ? filterPinnedSelect.value : settings.filterPinned;
  if (mode === "pinned") return !!tab.pinned;
  if (mode === "unpinned") return !tab.pinned;
  return true;
}

function passesAgeFilter(tab) {
  const days = filterAgeInput ? Number(filterAgeInput.value) || 0 : Number(settings.filterAgeDays) || 0;
  if (!days) return true;
  if (!tab.lastAccessed) return true;
  const cutoff = Date.now() - days * 86400000;
  return tab.lastAccessed <= cutoff;
}

/**
 * Language filter. Tabs whose language is unknown always pass so a
 * half-finished detection never hides rows.
 */
function passesLangFilter(tab) {
  const lang = langFilter ? langFilter.value : "";
  if (!lang) return true;
  const info = tabLanguages[tab.id];
  if (!info || !info.lang) return true;
  return info.lang === lang;
}

function matchesSearch(tab, searchTerm) {
  if (!searchTerm) return true;
  const title = (tab.title || "").toLowerCase();
  const url = (tab.url || tab.pendingUrl || "").toLowerCase();
  return title.includes(searchTerm) || url.includes(searchTerm);
}

/**
 * Tag-filter membership. Empty `activeTagFilter` short-circuits to true
 * so we don't pay the per-tab `getTagsFor` lookup when no filter is on.
 */
function passesTagFilter(tab) {
  if (!Array.isArray(activeTagFilter) || activeTagFilter.length === 0) return true;
  if (typeof tabMatchesTagFilter !== "function") return true;
  const url = tab.url || tab.pendingUrl || "";
  return tabMatchesTagFilter(url, tabTagsMap, activeTagFilter);
}

function truncateText(text, maxLength) {
  if (!text) return "";
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 1) + "\u2026";
}

function formatTabsWithDetail(count, detail, singularKey, pluralKey) {
  return t(count === 1 ? singularKey : pluralKey, count, detail);
}

function rebuildBucketsFromFilters() {
  const collapseSubdomains = settings.collapseSubdomains;
  const viewMode = settings.viewMode || "group-domain";
  const groupByGroup = viewMode === "group-domain" || viewMode === "group";
  const groupByDomain = viewMode === "group-domain" || viewMode === "domain";
  const filteredTabs = allTabs.filter((tab) =>
    selectedGroupIds.has(getGroupId(tab))
  );

  currentTabs = filteredTabs;
  currentGroups = groupByGroup
    ? buildGroupBuckets(filteredTabs, groupsById, { collapseSubdomains })
    : [];
  currentDomains = groupByDomain
    ? buildDomainBuckets(filteredTabs, groupsById, { collapseSubdomains })
    : [];

  render();
}

async function loadTabData() {
  const scope = scopeSelect.value;
  let windowId;

  if (scope === "current") {
    windowId = await getCurrentWindowId();
  }

  const [tabs, groups] = await Promise.all([
    tabsQuery(windowId ? { windowId } : {}),
    tabGroupsQuery(windowId ? { windowId } : {})
  ]);

  allTabs = tabs;
  const liveIds = new Set(tabs.map(t => t.id));
  for (const id of selectedTabIds) { if (!liveIds.has(id)) selectedTabIds.delete(id); }
  allGroups = groups;
  groupsById = new Map(groups.map((g) => [g.id, g]));
  availableGroups = buildAvailableGroups(groups);
  ensureGroupSelection();
  renderGroupFilter();
  rebuildBucketsFromFilters();
}

function renderEmpty(searchTerm, minTabs) {
  const empty = document.createElement("div");
  empty.className = "empty";
  empty.dataset.ui = "empty-state";
  empty.textContent = t("empty_no_match");
  const hint = document.createElement("div");
  hint.className = "panel-item-meta";
  hint.textContent = t("empty_no_match_hint");
  empty.appendChild(hint);
  const action = document.createElement("button");
  action.textContent = t("btn_clear_filters");
  action.addEventListener("click", clearFilters);
  empty.appendChild(action);
  bucketList.appendChild(empty);
}

function renderActiveFilters() {
  if (!activeFilters) return;
  clearElement(activeFilters);

  const chips = [];
  const search = searchInput ? searchInput.value.trim() : settings.search;
  const pinned = filterPinnedSelect ? filterPinnedSelect.value : settings.filterPinned;
  const ageDays = filterAgeInput ? Number(filterAgeInput.value) || 0 : Number(settings.filterAgeDays) || 0;
  const minTabs = minTabsInput ? Number(minTabsInput.value) || 1 : Number(settings.minTabs) || 1;
  const scope = scopeSelect ? scopeSelect.value : settings.scope;

  if (search) chips.push({ text: t("filter_search", search), clear: () => { if (searchInput) searchInput.value = ""; updateSetting("search", ""); } });
  if (pinned && pinned !== "all") chips.push({ text: t("filter_pinned", pinned), clear: () => { if (filterPinnedSelect) filterPinnedSelect.value = "all"; updateSetting("filterPinned", "all"); } });
  if (ageDays) chips.push({ text: t("filter_age", ageDays), clear: () => { if (filterAgeInput) filterAgeInput.value = "0"; updateSetting("filterAgeDays", 0); } });
  if (minTabs > 1) chips.push({ text: t("filter_min_tabs", minTabs), clear: () => { if (minTabsInput) minTabsInput.value = "1"; updateSetting("minTabs", 1); } });
  if (scope === "current") chips.push({ text: t("filter_scope_current"), clear: () => { if (scopeSelect) scopeSelect.value = "all"; updateSetting("scope", "all"); loadData(); return true; } });

  if (!chips.length) return;

  for (const item of chips) {
    const chip = document.createElement("span");
    chip.className = "filter-chip";

    const label = document.createElement("span");
    label.textContent = item.text;

    const dismiss = document.createElement("button");
    dismiss.className = "filter-chip-dismiss";
    dismiss.textContent = "\u00d7";
    dismiss.setAttribute("aria-label", t("aria_remove_filter", item.text));
    dismiss.addEventListener("click", (e) => {
      e.stopPropagation();
      const needsReload = item.clear();
      if (!needsReload) render();
    });

    chip.appendChild(label);
    chip.appendChild(dismiss);
    activeFilters.appendChild(chip);
  }

}

function clearFilters() {
  if (searchInput) searchInput.value = "";
  if (filterPinnedSelect) filterPinnedSelect.value = "all";
  if (filterAgeInput) filterAgeInput.value = "0";
  if (minTabsInput) minTabsInput.value = "1";
  updateSetting("search", "");
  updateSetting("filterPinned", "all");
  updateSetting("filterAgeDays", 0);
  updateSetting("minTabs", 1);
  render();
}

function renderTabList(tabs, sortMode, useSortMode) {
  const tabList = document.createElement("div");
  tabList.className = "tab-list";
  tabList.dataset.ui = "tab-list";

  const template = document.getElementById("tab-row-template");
  const sortedTabs = useSortMode
    ? sortTabsByMode(tabs, sortMode)
    : sortTabsByLastAccessed(tabs);

  for (const tab of sortedTabs) {
    const row = template.content.firstElementChild.cloneNode(true);
    row.dataset.tabId = String(tab.id);
    const titleEl = row.querySelector(".tab-title");
    const titleTextEl = row.querySelector(".tab-title-text");
    const faviconEl = row.querySelector(".tab-favicon");
    const metaEl = row.querySelector(".tab-meta");
    const focusBtn = row.querySelector(".tab-focus");
    const closeBtn = row.querySelector(".tab-close");
    const actions = row.querySelector(".tab-actions");
    const groupBtn = document.createElement("button");

    titleTextEl.textContent = tab.title || t("untitled");
    titleEl.dataset.ui = "tab-title";

    const safeTabIcon = faviconUrlForTab(tab);
    const faviconUrls = safeTabIcon ? [safeTabIcon, FALLBACK_GLOBE_URL] : [FALLBACK_GLOBE_URL];
    const faviconSources = safeTabIcon ? ["tab", "fallback"] : ["fallback"];
    faviconEl.referrerPolicy = "no-referrer";
    faviconEl.loading = "lazy";
    setImageWithFallback(faviconEl, faviconUrls, faviconSources);

    metaEl.dataset.ui = "tab-meta";
    clearElement(metaEl);
    const metaLine = document.createElement("div");
    metaLine.className = "tab-meta-line";

    const dateSpan = document.createElement("span");
    dateSpan.textContent = formatDateTime(tab.lastAccessed);

    const urlSpan = document.createElement("span");
    urlSpan.className = "tab-url";
    const fullUrl = tab.url || tab.pendingUrl || t("no_url");
    urlSpan.textContent = truncateText(fullUrl, 100);
    urlSpan.title = fullUrl;

    metaLine.appendChild(dateSpan);
    metaLine.appendChild(urlSpan);

    // Lifecycle state badge — cheap stand-in for per-tab memory (Chrome's
    // `chrome.processes` API requires the dev-channel-only `processes`
    // permission, which the stable channel rejects at manifest install).
    // Discarded/unloaded tabs cost ≈0 RAM; active loaded tabs cost real
    // memory. Showing the state lets the user pick discard candidates
    // without the restricted API.
    const stateSpan = document.createElement("span");
    stateSpan.className = "tab-state-badge";
    if (tab.discarded || tab.status === "unloaded") {
      stateSpan.dataset.state = "discarded";
      stateSpan.textContent = t("tab_state_discarded");
      stateSpan.title = t("tab_state_discarded_tip");
    } else if (tab.status === "loading") {
      stateSpan.dataset.state = "loading";
      stateSpan.textContent = t("tab_state_loading");
      stateSpan.title = t("tab_state_loading_tip");
    } else if (tab.audible) {
      stateSpan.dataset.state = "audible";
      stateSpan.textContent = t("tab_state_audible");
      stateSpan.title = t("tab_state_audible_tip");
    } else {
      stateSpan.dataset.state = "active";
      stateSpan.textContent = t("tab_state_loaded");
      stateSpan.title = t("tab_state_loaded_tip");
    }
    metaLine.appendChild(stateSpan);

    metaEl.appendChild(metaLine);
    renderTabAnnotations(metaEl, tab);

    if (tab.pinned) {
      const pin = document.createElement("span");
      pin.className = "pinned";
      pin.textContent = t("pinned_badge");
      titleEl.appendChild(pin);
    }

    applyIconButton(focusBtn, {
      icon: "focus",
      label: t("btn_focus"),
      tooltip: t("tooltip_focus_tab"),
      ui: "tab-focus"
    });
    applyIconButton(closeBtn, {
      icon: "close",
      label: t("btn_close"),
      tooltip: t("tooltip_close_tab"),
      ui: "tab-close"
    });

    setupGroupButton(groupBtn, tab, "tab-group-add");
    if (actions && closeBtn) {
      actions.insertBefore(groupBtn, closeBtn);
    } else if (actions) {
      actions.appendChild(groupBtn);
    }

    tabList.appendChild(row);
  }

  return tabList;
}

/**
 * Render the annotation strip (tag chips + add-tag input + note button)
 * inside a row's `.tab-meta`. Idempotent: calling it again on the same
 * row replaces the previous strip, so edits can re-render in-place
 * without rebuilding the whole list.
 */
function renderTabAnnotations(metaEl, tab) {
  if (!metaEl || !tab) return;
  const url = tab.url || tab.pendingUrl || "";
  if (!url) return;
  // Remove any prior strip (idempotent re-render).
  const prior = metaEl.querySelector(".tab-annotations");
  if (prior) prior.remove();

  const strip = document.createElement("div");
  strip.className = "tab-annotations";
  strip.dataset.url = url;

  const tags = (typeof getTagsFor === "function") ? getTagsFor(url, tabTagsMap) : [];
  for (const tag of tags) {
    const chip = document.createElement("span");
    chip.className = "tab-tag-chip";
    chip.dataset.tag = tag;
    chip.textContent = tag;
    chip.title = t("tab_tag_click_to_filter") || "Click to filter by this tag";
    chip.tabIndex = 0;
    chip.setAttribute("role", "button");
    chip.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleTagFilter(tag);
    });
    const remove = document.createElement("button");
    remove.className = "tab-tag-chip-remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", t("btn_remove_tag") || "Remove tag");
    remove.addEventListener("click", (e) => {
      e.stopPropagation();
      const next = tags.filter(x => x !== tag);
      tabTagsMap = setTagsFor(url, next, tabTagsMap);
      persistTabTags();
      renderTabAnnotations(metaEl, tab);
      renderTagFilterChips();
    });
    chip.appendChild(remove);
    strip.appendChild(chip);
  }

  // Add-tag input — invisible until the "+ tag" affordance is clicked,
  // so rows without tags don't carry visual clutter for users who never
  // use the feature.
  const addBtn = document.createElement("button");
  addBtn.className = "tab-tag-add";
  addBtn.type = "button";
  addBtn.textContent = "+ " + (t("label_tag") || "tag");
  addBtn.title = t("tab_tag_add_tooltip") || "Add a tag to this tab";
  addBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    addBtn.hidden = true;
    const input = document.createElement("input");
    input.type = "text";
    input.className = "tab-tag-input";
    input.placeholder = t("tab_tag_input_placeholder") || "tag name…";
    input.maxLength = 32;
    const commit = () => {
      const v = input.value.trim();
      input.removeEventListener("blur", commit);
      input.remove();
      addBtn.hidden = false;
      if (!v) return;
      const next = tags.concat([v]);
      tabTagsMap = setTagsFor(url, next, tabTagsMap);
      persistTabTags();
      renderTabAnnotations(metaEl, tab);
      renderTagFilterChips();
    };
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); commit(); }
      else if (ev.key === "Escape") { ev.preventDefault(); input.value = ""; commit(); }
    });
    input.addEventListener("blur", commit);
    strip.insertBefore(input, addBtn);
    input.focus();
  });
  strip.appendChild(addBtn);

  // Note button — toggles a small inline textarea editor. We don't use a
  // modal because the dashboard already has too many; an inline editor
  // feels closer to a sticky note attached to the row.
  const existingNote = (typeof getNoteFor === "function") ? getNoteFor(url, tabNotesMap) : "";
  const noteBtn = document.createElement("button");
  noteBtn.className = "tab-note-btn";
  noteBtn.type = "button";
  noteBtn.dataset.hasNote = existingNote ? "1" : "0";
  noteBtn.textContent = existingNote ? "📝" : "📝+";
  noteBtn.setAttribute("aria-label", existingNote ? t("tab_note_edit_tooltip") : t("tab_note_add_tooltip"));
  noteBtn.title = existingNote
    ? (t("tab_note_edit_tooltip") || "Edit note") + ": " + existingNote.slice(0, 80)
    : (t("tab_note_add_tooltip") || "Add a note");
  noteBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const existingEditor = strip.parentElement.querySelector(".tab-note-editor");
    if (existingEditor) { existingEditor.remove(); return; }
    const editor = document.createElement("textarea");
    editor.className = "tab-note-editor";
    editor.rows = 3;
    editor.maxLength = 4096;
    editor.value = existingNote;
    editor.placeholder = t("tab_note_editor_placeholder") || "Write a note about this tab…";
    const commit = () => {
      editor.removeEventListener("blur", commit);
      const v = editor.value;
      editor.remove();
      tabNotesMap = setNoteFor(url, v, tabNotesMap);
      persistTabNotes();
      renderTabAnnotations(metaEl, tab);
    };
    editor.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") { ev.preventDefault(); editor.value = existingNote; commit(); }
      // Cmd/Ctrl+Enter commits without blur (faster than reaching for the mouse).
      if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); commit(); }
    });
    editor.addEventListener("blur", commit);
    strip.parentElement.appendChild(editor);
    editor.focus();
  });
  strip.appendChild(noteBtn);

  metaEl.appendChild(strip);
}

/**
 * Toggle a tag in the active filter set and re-render. Called from
 * chip clicks (per-row) and from the toolbar tag-filter list.
 */
function toggleTagFilter(tag) {
  const clean = (typeof sanitiseTag === "function") ? sanitiseTag(tag) : String(tag || "").toLowerCase().trim();
  if (!clean) return;
  const i = activeTagFilter.indexOf(clean);
  if (i >= 0) activeTagFilter.splice(i, 1);
  else activeTagFilter.push(clean);
  renderTagFilterChips();
  render();
}

/**
 * Re-render the toolbar tag-filter chip strip from `tabTagsMap`. Hidden
 * when no tags exist anywhere — until the user creates one, the row is
 * dead UI weight.
 */
function renderTagFilterChips() {
  const row = document.getElementById("tag-filter-row");
  const host = document.getElementById("tag-filter-chips");
  const clearBtn = document.getElementById("tag-filter-clear");
  if (!row || !host) return;
  const index = (typeof buildTagIndex === "function") ? buildTagIndex(tabTagsMap) : [];
  if (index.length === 0) {
    row.hidden = true;
    activeTagFilter = [];
    return;
  }
  row.hidden = false;
  clearElement(host);
  for (const { tag, count } of index) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag-filter-chip";
    chip.dataset.tag = tag;
    const active = activeTagFilter.includes(tag);
    chip.dataset.active = active ? "1" : "0";
    chip.setAttribute("aria-pressed", active ? "true" : "false");
    chip.textContent = `${tag} (${count})`;
    chip.addEventListener("click", () => toggleTagFilter(tag));
    host.appendChild(chip);
  }
  if (clearBtn) {
    clearBtn.hidden = activeTagFilter.length === 0;
    if (!clearBtn.dataset.bound) {
      clearBtn.dataset.bound = "1";
      clearBtn.addEventListener("click", () => {
        activeTagFilter = [];
        renderTagFilterChips();
        render();
      });
    }
  }
}

function renderSingleTabDomain(domainBucket, tab) {
  const wrapper = document.createElement("div");
  wrapper.className = "domain-details domain-single";
  wrapper.dataset.ui = "domain-section";
  wrapper.dataset.domain = domainBucket.domain;

  const row = document.createElement("div");
  row.className = "domain-single-row";
  row.dataset.tabId = String(tab.id);

  const titleLine = document.createElement("div");
  titleLine.className = "domain-title-line";

  const favicon = document.createElement("img");
  favicon.className = "domain-favicon";
  favicon.alt = "";
  favicon.referrerPolicy = "no-referrer";
  favicon.loading = "lazy";
  const safeIcon = faviconUrlForTab(tab);
  if (safeIcon) {
    setImageWithFallback(favicon, [safeIcon, FALLBACK_GLOBE_URL], ["tab", "fallback"]);
  } else {
    setImageWithFallback(favicon, [FALLBACK_GLOBE_URL], ["fallback"]);
  }

  const title = document.createElement("strong");
  title.textContent = tab.title || t("untitled");

  titleLine.appendChild(favicon);
  titleLine.appendChild(title);

  if (tab.pinned) {
    const pin = document.createElement("span");
    pin.className = "pinned";
    pin.textContent = t("pinned_badge");
    titleLine.appendChild(pin);
  }

  const meta = document.createElement("div");
  meta.className = "bucket-meta";
  const fullUrl = tab.url || tab.pendingUrl || t("no_url");
  const urlSpan = document.createElement("span");
  urlSpan.className = "tab-url";
  urlSpan.textContent = truncateText(fullUrl, 100);
  urlSpan.title = fullUrl;
  const dateSpan = document.createElement("span");
  dateSpan.textContent = t("last_accessed", formatDateTime(tab.lastAccessed || domainBucket.lastAccessedMax));
  meta.appendChild(dateSpan);
  meta.appendChild(urlSpan);

  const header = document.createElement("div");
  header.className = "bucket-title";
  header.appendChild(titleLine);
  header.appendChild(meta);

  const actions = document.createElement("div");
  actions.className = "bucket-actions";

  const focusBtn = document.createElement("button");
  applyIconButton(focusBtn, {
    icon: "focus",
    label: t("btn_focus"),
    tooltip: t("tooltip_focus_tab"),
    ui: "tab-focus"
  });

  const closeBtn = document.createElement("button");
  closeBtn.className = "btn-danger";
  applyIconButton(closeBtn, {
    icon: "close",
    label: t("btn_close"),
    tooltip: t("tooltip_close_tab"),
    ui: "tab-close"
  });

  actions.appendChild(focusBtn);
  const groupBtn = document.createElement("button");
  setupGroupButton(groupBtn, tab, "tab-group-add");
  actions.appendChild(groupBtn);
  actions.appendChild(closeBtn);

  row.appendChild(header);
  row.appendChild(actions);
  wrapper.appendChild(row);
  return wrapper;
}

function renderDomainSection(domainBucket, tabsFiltered, sortMode) {
  if (tabsFiltered.length === 1) {
    return renderSingleTabDomain(domainBucket, tabsFiltered[0]);
  }

  const domainDetails = document.createElement("details");
  domainDetails.className = "domain-details";
  domainDetails.open = true;
  domainDetails.dataset.ui = "domain-section";
  domainDetails.dataset.domain = domainBucket.domain;

  const domainSummary = document.createElement("summary");
  domainSummary.dataset.ui = "domain-summary";

  const domainHeader = document.createElement("div");
  domainHeader.className = "bucket-title";

  const domainTitleLine = document.createElement("div");
  domainTitleLine.className = "domain-title-line";

  const domainFavicon = document.createElement("img");
  domainFavicon.className = "domain-favicon";
  domainFavicon.alt = "";

  const domainTitle = document.createElement("strong");
  domainTitle.textContent = domainBucket.domain;

  // Pick the first tab in this domain bucket whose favicon resolves under
  // the new `_favicon`-API-aware helper. With the helper, *any* tab whose
  // page URL is http/https produces a CSP-safe URL, so this typically
  // succeeds on the first match; the find loop is kept for robustness.
  const domainFaviconUrl =
    tabsFiltered.map(faviconUrlForTab).find(Boolean) || null;
  domainFavicon.referrerPolicy = "no-referrer";
  domainFavicon.loading = "lazy";

  if (domainFaviconUrl) {
    setImageWithFallback(domainFavicon, [domainFaviconUrl, FALLBACK_GLOBE_URL], ["tab", "fallback"]);
  } else {
    setImageWithFallback(domainFavicon, [FALLBACK_GLOBE_URL], ["fallback"]);
  }

  const domainTriangle = document.createElement("span");
  domainTriangle.className = "collapse-toggle domain-collapse";
  domainTitleLine.appendChild(domainTriangle);
  domainTitleLine.appendChild(domainFavicon);
  domainTitleLine.appendChild(domainTitle);

  const domainBadges = document.createElement("div");
  domainBadges.className = "badges";

  const domainCount = document.createElement("span");
  domainCount.className = "badge";
  domainCount.textContent = tabsFiltered.length === 1 ? t("tab_count", tabsFiltered.length) : t("tabs_count", tabsFiltered.length);
  domainBadges.appendChild(domainCount);

  const domainPinned = tabsFiltered.filter((tab) => tab.pinned).length;
  if (domainPinned) {
    const pinBadge = document.createElement("span");
    pinBadge.className = "badge";
    pinBadge.textContent = t("pinned_count", domainPinned);
    domainBadges.appendChild(pinBadge);
  }

  const domainMeta = document.createElement("div");
  domainMeta.className = "bucket-meta";
  const domainLastAccessed = tabsFiltered.reduce(
    (max, tab) => Math.max(max, tab.lastAccessed || 0), 0
  );
  domainMeta.textContent = t("last_accessed", formatDateTime(domainLastAccessed || domainBucket.lastAccessedMax));

  domainHeader.appendChild(domainTitleLine);
  domainHeader.appendChild(domainBadges);
  domainHeader.appendChild(domainMeta);

  const domainActions = document.createElement("div");
  domainActions.className = "bucket-actions";

  const groupBtn = document.createElement("button");
  setupGroupButton(groupBtn, tabsFiltered, "domain-group-add");

  const closeDomain = document.createElement("button");
  closeDomain.className = "btn-danger";
  applyIconButton(closeDomain, {
    icon: "close",
    label: t("btn_close_domain"),
    tooltip: t("tooltip_close_domain"),
    ui: "domain-close"
  });
  let confirmPending = false;
  let confirmTimer = null;
  closeDomain.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (confirmPending) {
      clearTimeout(confirmTimer);
      closeTabs(tabsFiltered);
      return;
    }
    confirmPending = true;
    closeDomain.setAttribute("data-tooltip", t("btn_close_domain_confirm"));
    closeDomain.setAttribute("aria-label", t("btn_close_domain_confirm"));
    closeDomain.classList.add("btn-confirm");
    confirmTimer = setTimeout(() => {
      confirmPending = false;
      closeDomain.setAttribute("data-tooltip", t("tooltip_close_domain"));
      closeDomain.setAttribute("aria-label", t("btn_close_domain"));
      closeDomain.classList.remove("btn-confirm");
    }, 3000);
  });

  domainActions.appendChild(groupBtn);
  domainActions.appendChild(closeDomain);

  const domainTabIds = tabsFiltered.map((tab) => tab.id);
  domainSummary.addEventListener("click", (e) => {
    e.preventDefault();
    if (e.target.closest(".collapse-toggle")) {
      domainDetails.open = !domainDetails.open;
      return;
    }
    if (e.target.closest("button")) return;
    handleBucketSelect(domainTabIds);
  });

  domainSummary.appendChild(domainHeader);
  domainSummary.appendChild(domainActions);
  domainDetails.appendChild(domainSummary);
  domainDetails.appendChild(renderTabList(tabsFiltered, sortMode, true));

  return domainDetails;
}

function renderGroupSection(group, domainsFiltered, sortMode) {
  const details = document.createElement("details");
  details.className = "group-details";
  details.open = true;
  details.dataset.groupId = String(group.groupId);

  const summary = document.createElement("summary");
  const titleWrap = document.createElement("div");
  titleWrap.className = "bucket-title";

  const titleLine = document.createElement("div");
  titleLine.className = "group-title";

  const titleDot = document.createElement("span");
  titleDot.className = "group-color collapse-toggle";
  titleDot.style.color = group.groupColor;

  const titleText = document.createElement("strong");
  titleText.textContent = group.groupTitle;

  const badges = document.createElement("div");
  badges.className = "badges";

  const groupBadge = document.createElement("span");
  groupBadge.className = "badge";
  groupBadge.textContent = domainsFiltered.length === 1 ? t("domain_count", domainsFiltered.length) : t("domains_count", domainsFiltered.length);
  badges.appendChild(groupBadge);

  const countBadge = document.createElement("span");
  countBadge.className = "badge";
  countBadge.textContent = group.groupTotalTabs === 1 ? t("tab_count", group.groupTotalTabs) : t("tabs_count", group.groupTotalTabs);
  badges.appendChild(countBadge);

  const pinnedCount = domainsFiltered.reduce((sum, db) => sum + db.tabsFiltered.filter((t) => t.pinned).length, 0);
  if (pinnedCount) {
    const pinBadge = document.createElement("span");
    pinBadge.className = "badge";
    pinBadge.textContent = t("pinned_count", pinnedCount);
    badges.appendChild(pinBadge);
  }

  const meta = document.createElement("div");
  meta.className = "bucket-meta";
  meta.textContent = t("last_accessed", formatDateTime(group.groupLastAccessedMax || group.lastAccessedMax));

  titleLine.appendChild(titleDot);
  titleLine.appendChild(titleText);
  titleWrap.appendChild(titleLine);
  titleWrap.appendChild(badges);
  titleWrap.appendChild(meta);

  const actions = document.createElement("div");
  actions.className = "group-actions";

  const closeGroup = document.createElement("button");
  closeGroup.className = "btn-danger";
  applyIconButton(closeGroup, {
    icon: "close",
    label: t("btn_close_group"),
    tooltip: t("tooltip_close_group"),
    ui: "group-close"
  });
  closeGroup.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeTabs(domainsFiltered.flatMap((db) => db.tabsFiltered));
  });
  actions.appendChild(closeGroup);

  const groupAllTabs = domainsFiltered.flatMap((db) => db.tabsFiltered);
  const groupTabIds = groupAllTabs.map((tab) => tab.id);

  const windowIds = new Set(groupAllTabs.map((tab) => tab.windowId));
  if (windowIds.size > 1) {
    const winBadge = document.createElement("span");
    winBadge.className = "badge";
    winBadge.textContent = t("windows_count", windowIds.size);
    badges.appendChild(winBadge);
  }

  summary.addEventListener("click", (e) => {
    e.preventDefault();
    if (e.target.closest(".collapse-toggle")) {
      details.open = !details.open;
      return;
    }
    if (e.target.closest("button")) return;
    handleBucketSelect(groupTabIds);
  });

  summary.appendChild(titleWrap);
  summary.appendChild(actions);
  details.appendChild(summary);

  for (const domainBucket of domainsFiltered) {
    details.appendChild(renderDomainSection(domainBucket, domainBucket.tabsFiltered, sortMode));
  }

  bucketList.appendChild(details);
}

function renderGroupOnlySection(group, tabsFiltered, sortMode) {
  const details = document.createElement("details");
  details.className = "group-details";
  details.open = true;
  details.dataset.groupId = String(group.groupId);

  const summary = document.createElement("summary");
  const titleWrap = document.createElement("div");
  titleWrap.className = "bucket-title";

  const titleLine = document.createElement("div");
  titleLine.className = "group-title";

  const titleDot = document.createElement("span");
  titleDot.className = "group-color collapse-toggle";
  titleDot.style.color = group.groupColor;

  const titleText = document.createElement("strong");
  titleText.textContent = group.groupTitle;

  const badges = document.createElement("div");
  badges.className = "badges";

  const countBadge = document.createElement("span");
  countBadge.className = "badge";
  countBadge.textContent = tabsFiltered.length === 1 ? t("tab_count", tabsFiltered.length) : t("tabs_count", tabsFiltered.length);
  badges.appendChild(countBadge);

  const pinnedCount = tabsFiltered.filter((tab) => tab.pinned).length;
  if (pinnedCount) {
    const pinBadge = document.createElement("span");
    pinBadge.className = "badge";
    pinBadge.textContent = t("pinned_count", pinnedCount);
    badges.appendChild(pinBadge);
  }

  const meta = document.createElement("div");
  meta.className = "bucket-meta";
  const groupLastAccessed = tabsFiltered.reduce((max, tab) => Math.max(max, tab.lastAccessed || 0), 0);
  meta.textContent = t("last_accessed", formatDateTime(groupLastAccessed || group.lastAccessedMax));

  titleLine.appendChild(titleDot);
  titleLine.appendChild(titleText);
  titleWrap.appendChild(titleLine);
  titleWrap.appendChild(badges);
  titleWrap.appendChild(meta);

  const actions = document.createElement("div");
  actions.className = "group-actions";

  const closeGroup = document.createElement("button");
  closeGroup.className = "btn-danger";
  applyIconButton(closeGroup, {
    icon: "close",
    label: t("btn_close_group"),
    tooltip: t("tooltip_close_group"),
    ui: "group-close"
  });
  closeGroup.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeTabs(tabsFiltered);
  });
  actions.appendChild(closeGroup);

  const groupOnlyTabIds = tabsFiltered.map((tab) => tab.id);

  const windowIds = new Set(tabsFiltered.map((tab) => tab.windowId));
  if (windowIds.size > 1) {
    const winBadge = document.createElement("span");
    winBadge.className = "badge";
    winBadge.textContent = t("windows_count", windowIds.size);
    badges.appendChild(winBadge);
  }

  summary.addEventListener("click", (e) => {
    e.preventDefault();
    if (e.target.closest(".collapse-toggle")) {
      details.open = !details.open;
      return;
    }
    if (e.target.closest("button")) return;
    handleBucketSelect(groupOnlyTabIds);
  });

  summary.appendChild(titleWrap);
  summary.appendChild(actions);
  details.appendChild(summary);
  details.appendChild(renderTabList(tabsFiltered, sortMode, true));

  bucketList.appendChild(details);
}

function renderDomainOnlySection(domainBucket, tabsFiltered, sortMode) {
  bucketList.appendChild(renderDomainSection(domainBucket, tabsFiltered, sortMode));
}

function renderFlatTabs(tabs, sortMode) {
  const list = renderTabList(tabs, sortMode, true);
  list.dataset.ui = "flat-list";
  bucketList.appendChild(list);
}

function buildDuplicateGroupsLocal(tabs) {
  const map = new Map();
  const mode = settings.duplicatesMatchMode || "ignoreTracking";
  for (const tab of tabs) {
    const key = normalizeUrl(tab.url || tab.pendingUrl, mode);
    if (!key) continue;
    if (!map.has(key)) {
      map.set(key, { key, tabs: [] });
    }
    map.get(key).tabs.push(tab);
  }
  return Array.from(map.values()).filter((group) => group.tabs.length > 1);
}

function renderDuplicates() {
  if (!dupList) return;
  clearElement(dupList);

  const searchTerm = searchInput.value.trim().toLowerCase();
  const tabsForDuplicates = currentTabs
    .filter((tab) => passesPinnedFilter(tab) && passesAgeFilter(tab) && passesTagFilter(tab) && passesLangFilter(tab))
    .filter((tab) => matchesSearch(tab, searchTerm));

  const groups = buildDuplicateGroupsLocal(tabsForDuplicates);

  if (!groups.length) {
    const empty = document.createElement("div");
    empty.className = "panel-item";
    empty.textContent = t("empty_no_duplicates");
    dupList.appendChild(empty);
    return;
  }

  for (const group of groups) {
    const item = document.createElement("div");
    item.className = "panel-item";

    const metaDiv = document.createElement("div");
    const domain = getDomainFromUrl(group.key, { collapseSubdomains: false });
    const count = group.tabs.length;
    const title = document.createElement("div");
    title.textContent = domain;
    const subtitle = document.createElement("div");
    subtitle.className = "panel-item-meta";
    subtitle.textContent = formatTabsWithDetail(count, group.key, "tab_with_url", "tabs_with_url");
    metaDiv.appendChild(title);
    metaDiv.appendChild(subtitle);

    const actions = document.createElement("div");
    actions.className = "tab-actions";

    const closeNewest = document.createElement("button");
    closeNewest.textContent = t("btn_keep_newest");
    closeNewest.className = "btn-danger";
    closeNewest.addEventListener("click", () => closeDuplicateGroup(group, true));

    const closeOldest = document.createElement("button");
    closeOldest.textContent = t("btn_keep_oldest");
    closeOldest.className = "btn-danger";
    closeOldest.addEventListener("click", () => closeDuplicateGroup(group, false));

    actions.appendChild(closeNewest);
    actions.appendChild(closeOldest);

    item.appendChild(metaDiv);
    item.appendChild(actions);
    dupList.appendChild(item);
  }
}

function closeDuplicateGroup(group, keepNewest) {
  const includePinned = dupIncludePinnedToggle.checked;
  const sorted = group.tabs.slice().sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
  const keep = keepNewest ? sorted[sorted.length - 1] : sorted[0];
  const toClose = sorted.filter((tab) => tab !== keep);
  const filteredClose = includePinned ? toClose : toClose.filter((tab) => !tab.pinned);
  if (!filteredClose.length) return;
  closeTabs(filteredClose);
  showUndoToast(filteredClose.length === 1 ? t("closed_dup_tabs", filteredClose.length) : t("closed_dup_tabs_plural", filteredClose.length));
}

function closeAllDuplicates(keepNewest) {
  const includePinned = dupIncludePinnedToggle.checked;
  const searchTerm = searchInput.value.trim().toLowerCase();
  const tabsForDuplicates = currentTabs
    .filter((tab) => passesPinnedFilter(tab) && passesAgeFilter(tab) && passesTagFilter(tab) && passesLangFilter(tab))
    .filter((tab) => matchesSearch(tab, searchTerm));

  const groups = buildDuplicateGroupsLocal(tabsForDuplicates);
  const toClose = [];

  for (const group of groups) {
    const sorted = group.tabs.slice().sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
    const keep = keepNewest ? sorted[sorted.length - 1] : sorted[0];
    for (const tab of sorted) {
      if (tab === keep) continue;
      if (!includePinned && tab.pinned) continue;
      toClose.push(tab);
    }
  }

  if (!toClose.length) return;
  closeTabs(toClose);
  showUndoToast(toClose.length === 1 ? t("closed_dup_tabs", toClose.length) : t("closed_dup_tabs_plural", toClose.length));
}

async function loadSessions() {
  const sessions = await getLocal(STORAGE_KEYS.sessions, []);
  renderSessions(Array.isArray(sessions) ? sessions : []);
}

function renderSessions(sessions) {
  if (!sessionList) return;
  clearElement(sessionList);
  if (!sessions.length) {
    const empty = document.createElement("div");
    empty.className = "panel-item";
    empty.textContent = t("empty_no_sessions");
    sessionList.appendChild(empty);
    return;
  }

  const sorted = sessions.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  for (const session of sorted) {
    const item = document.createElement("div");
    item.className = "panel-item";

    const metaDiv = document.createElement("div");
    const title = session.name || t("untitled");
    const count = session.tabs ? session.tabs.length : 0;
    const created = formatDateTime(session.createdAt);
    const titleEl = document.createElement("div");
    titleEl.textContent = title;
    const subtitle = document.createElement("div");
    subtitle.className = "panel-item-meta";
    subtitle.textContent = formatTabsWithDetail(count, created, "tab_with_date", "tabs_with_date");
    metaDiv.appendChild(titleEl);
    metaDiv.appendChild(subtitle);

    const actions = document.createElement("div");
    actions.className = "tab-actions";

    const restoreBtn = document.createElement("button");
    restoreBtn.textContent = t("btn_restore");
    restoreBtn.addEventListener("click", () => restoreSession(session));

    const deleteBtn = document.createElement("button");
    deleteBtn.textContent = t("btn_delete");
    deleteBtn.addEventListener("click", () => deleteSession(session.id));

    actions.appendChild(restoreBtn);
    actions.appendChild(deleteBtn);
    item.appendChild(metaDiv);
    item.appendChild(actions);
    sessionList.appendChild(item);
  }
}

// Session writes go through the service worker (shared storage mutex).
// Resolves to the updated sessions array, or null on failure.
function sendSessionsMessage(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (res) => {
        if (chrome.runtime.lastError || !res || !res.ok) {
          log("sessions:write-error", chrome.runtime.lastError ? chrome.runtime.lastError.message : (res && res.error));
          resolve(null);
          return;
        }
        resolve(Array.isArray(res.sessions) ? res.sessions : []);
      });
    } catch (err) {
      log("sessions:write-error", err);
      resolve(null);
    }
  });
}

async function saveSession() {
  if (!sessionNameInput) return;
  const name = sessionNameInput.value.trim();
  const sessionName = name || t("session_default_name", new Date().toLocaleString());

  const groupsMeta = {};
  for (const group of allGroups) {
    groupsMeta[String(group.id)] = {
      title: group.title || t("untitled_group"),
      color: group.color || "grey"
    };
  }

  const tabsSorted = currentTabs.slice().sort((a, b) => {
    if (a.windowId !== b.windowId) return a.windowId - b.windowId;
    return (a.index || 0) - (b.index || 0);
  });

  const tabs = tabsSorted.map((tab) => ({
    url: tab.url || tab.pendingUrl || "",
    title: tab.title || "",
    pinned: !!tab.pinned,
    groupId: typeof tab.groupId === "number" ? tab.groupId : -1,
    windowId: tab.windowId,
    active: !!tab.active
  }));

  const session = {
    id: String(Date.now()),
    name: sessionName,
    createdAt: Date.now(),
    tabs,
    groups: groupsMeta
  };

  const nextSessions = await sendSessionsMessage({ type: "sessions:put", session });
  if (!nextSessions) return;
  sessionNameInput.value = "";
  renderSessions(nextSessions);
  trackAnalytics("sessionsSaved", tabs.length);
}

async function restoreSession(session) {
  if (!session || !Array.isArray(session.tabs) || session.tabs.length === 0) return;

  const tabs = session.tabs.filter((tab) => tab.url);
  if (!tabs.length) return;

  const first = tabs[0];
  const win = await createWindow({ url: first.url, focused: true });
  const windowId = win.id;
  const createdTabs = [];

  if (win.tabs && win.tabs[0]) {
    const firstTab = win.tabs[0];
    if (first.pinned) {
      try { await updateTab(firstTab.id, { pinned: true }); } catch (err) { log("session:pin-error", err); }
    }
    createdTabs.push({ tab: firstTab, data: first });
    suppressAutoRules([firstTab.id]);
  }

  for (let i = 1; i < tabs.length; i += 1) {
    const data = tabs[i];
    try {
      const created = await createTab({
        windowId,
        url: data.url,
        pinned: !!data.pinned,
        active: false
      });
      createdTabs.push({ tab: created, data });
      suppressAutoRules([created.id]);
    } catch (error) {
      log("session:tab-create-failed", { url: data.url, error });
    }
  }

  const groupMap = new Map();
  for (const item of createdTabs) {
    const gid = typeof item.data.groupId === "number" ? item.data.groupId : -1;
    if (gid < 0) continue;
    const groupInfo = session.groups ? session.groups[String(gid)] : null;
    const key = groupInfo ? groupInfo.title + "::" + groupInfo.color : String(gid);
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        tabIds: [],
        title: groupInfo ? groupInfo.title : t("default_group_title"),
        color: groupInfo ? groupInfo.color : "grey"
      });
    }
    groupMap.get(key).tabIds.push(item.tab.id);
  }

  for (const group of groupMap.values()) {
    if (!group.tabIds.length) continue;
    try {
      const gid = await groupTabIds({ tabIds: group.tabIds });
      await updateGroup(gid, { title: group.title, color: group.color });
    } catch (err) {
      log("session:group-error", err);
    }
  }

  const activeItem = createdTabs.find((item) => item.data.active);
  if (activeItem) {
    try { await updateTab(activeItem.tab.id, { active: true }); } catch (err) { log("session:activate-error", err); }
  }

  trackAnalytics("sessionsRestored", createdTabs.length);
}

async function deleteSession(sessionId) {
  const nextSessions = await sendSessionsMessage({ type: "sessions:delete", id: sessionId });
  if (!nextSessions) return;
  renderSessions(nextSessions);
}

let undoTimer = null;
// Tabs closed by the most recent dashboard close action; consumed by Undo.
let undoSnapshot = null;

function hideUndoToast() {
  if (undoToast) undoToast.hidden = true;
  undoSnapshot = null;
  if (undoTimer) {
    clearTimeout(undoTimer);
    undoTimer = null;
  }
}

/**
 * Show the toast. `snapshot` (array from snapshotTabs) enables multi-tab
 * undo; omit it to keep the one already recorded (a follow-up toast for the
 * same action). `noUndo` shows a plain message with the Undo button hidden.
 */
function showUndoToast(message, snapshot, noUndo) {
  if (!undoText || !undoToast) return;
  undoText.textContent = message;
  if (noUndo) undoSnapshot = null;
  else if (snapshot) undoSnapshot = snapshot;
  if (undoButton) undoButton.hidden = !!noUndo;
  undoToast.hidden = false;
  if (undoTimer) clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    undoToast.hidden = true;
    undoSnapshot = null;
    undoTimer = null;
  }, 8000);
}

function snapshotTabs(tabs) {
  const closedAt = Date.now();
  return (tabs || [])
    .filter((tab) => tab && (tab.url || tab.pendingUrl))
    .map((tab) => ({
      url: tab.url || tab.pendingUrl,
      title: tab.title || "",
      pinned: !!tab.pinned,
      windowId: tab.windowId,
      index: tab.index,
      groupId: typeof tab.groupId === "number" ? tab.groupId : -1,
      closedAt
    }));
}

function chromeCall(fn) {
  return new Promise((resolve) => {
    try {
      fn((res) => {
        void chrome.runtime.lastError;
        resolve(res);
      });
    } catch {
      resolve(undefined);
    }
  });
}

/**
 * Restore every tab in the snapshot. Prefers recently-closed session entries
 * (keeps history/scroll/form state) matched by URL newest-first, each used
 * once; anything left over is recreated with chrome.tabs.create.
 */
async function undoClose() {
  const snapshot = undoSnapshot;
  hideUndoToast();
  if (!snapshot || !snapshot.length) {
    await chromeCall((cb) => chrome.sessions.restore(cb));
    loadData();
    return;
  }
  const remaining = snapshot.slice();
  // Index of the snapshot item a recently-closed tab corresponds to: URL
  // match, same window when both sides know it, and closed within
  // [closedAt-2s, closedAt+5s]. `lastModifiedSec` is in seconds (Chrome's
  // sessions API); snapshot closedAt is in ms.
  const findMatch = (pool, url, windowId, lastModifiedSec) => {
    if (!url || !lastModifiedSec) return -1;
    const lm = lastModifiedSec * 1000;
    return pool.findIndex((item) => {
      if (item.url !== url) return false;
      if (typeof windowId === "number" && typeof item.windowId === "number" && item.windowId !== windowId) return false;
      return lm >= item.closedAt - 2000 && lm <= item.closedAt + 5000;
    });
  };
  const restoredIds = [];
  const recent = (await chromeCall((cb) => chrome.sessions.getRecentlyClosed({}, cb))) || [];
  // getRecentlyClosed is newest first.
  for (const entry of recent) {
    if (!remaining.length) break;
    if (entry.tab) {
      const url = entry.tab.url || entry.tab.pendingUrl;
      if (!entry.tab.sessionId) continue;
      const idx = findMatch(remaining, url, entry.tab.windowId, entry.lastModified);
      if (idx === -1) continue;
      remaining.splice(idx, 1);
      const res = await chromeCall((cb) => chrome.sessions.restore(entry.tab.sessionId, cb));
      if (res && res.tab && res.tab.id) { restoredIds.push(res.tab.id); suppressAutoRules([res.tab.id]); }
    } else if (entry.window && entry.window.sessionId && Array.isArray(entry.window.tabs) && entry.window.tabs.length) {
      // A whole window closed: restore it only if all of its tabs are ours.
      const pool = remaining.slice();
      const matched = [];
      const allMine = entry.window.tabs.every((wt) => {
        const idx = findMatch(pool, wt.url || wt.pendingUrl, wt.windowId, entry.lastModified);
        if (idx === -1) return false;
        matched.push(pool[idx]);
        pool.splice(idx, 1);
        return true;
      });
      if (!allMine) continue;
      matched.forEach((item) => remaining.splice(remaining.indexOf(item), 1));
      const res = await chromeCall((cb) => chrome.sessions.restore(entry.window.sessionId, cb));
      if (res && res.window && Array.isArray(res.window.tabs)) {
        const ids = res.window.tabs.map((rt) => rt.id).filter(Boolean);
        restoredIds.push(...ids);
        suppressAutoRules(ids);
      }
    }
  }

  if (remaining.length) {
    const wins = (await chromeCall((cb) => chrome.windows.getAll({}, cb))) || [];
    const liveWindows = new Set(wins.map((w) => w.id));
    const groups = chrome.tabGroups ? ((await chromeCall((cb) => chrome.tabGroups.query({}, cb))) || []) : [];
    const liveGroups = new Set(groups.map((g) => g.id));
    remaining.sort((a, b) => (a.index || 0) - (b.index || 0));
    for (const item of remaining) {
      const props = { url: item.url, pinned: item.pinned, active: false };
      if (liveWindows.has(item.windowId)) {
        props.windowId = item.windowId;
        if (typeof item.index === "number") props.index = item.index;
      }
      const created = await chromeCall((cb) => chrome.tabs.create(props, cb));
      if (!created || !created.id) continue;
      restoredIds.push(created.id);
      suppressAutoRules([created.id]);
      if (item.groupId !== -1 && liveGroups.has(item.groupId) && !item.pinned) {
        await chromeCall((cb) => chrome.tabs.group({ tabIds: [created.id], groupId: item.groupId }, cb));
      }
    }
  }
  loadData();
}

/** In-page confirmation (no native dialogs). Resolves true on confirm. */
function confirmInPage({ message, confirmLabel }) {
  return new Promise((resolve) => {
    const previouslyFocused = document.activeElement;
    const overlay = document.createElement("div");
    overlay.className = "confirm-overlay";
    const dialog = document.createElement("div");
    dialog.className = "confirm-dialog";
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-modal", "true");
    const msg = document.createElement("p");
    msg.className = "confirm-message";
    msg.id = "confirm-dialog-message";
    msg.textContent = message;
    dialog.setAttribute("aria-labelledby", msg.id);
    const actions = document.createElement("div");
    actions.className = "confirm-actions";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = t("btn_cancel");
    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "btn-danger";
    okBtn.textContent = confirmLabel;
    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    dialog.appendChild(msg);
    dialog.appendChild(actions);
    overlay.appendChild(dialog);

    const finish = (result) => {
      overlay.removeEventListener("keydown", onKey, true);
      overlay.remove();
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
      resolve(result);
    };
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); return; }
      if (e.key === "Tab") {
        e.preventDefault();
        (document.activeElement === cancelBtn ? okBtn : cancelBtn).focus();
      }
    };
    cancelBtn.addEventListener("click", () => finish(false));
    okBtn.addEventListener("click", () => finish(true));
    overlay.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlay);
    cancelBtn.focus();
  });
}

function showAchievementToast(names) {
  if (!achievementToast || !achievementText) return;
  const list = Array.isArray(names) ? names.filter(Boolean) : [];
  if (!list.length) return;
  if (list.length === 1) {
    achievementText.textContent = t("achievement_unlocked_message_single", list[0]);
  } else {
    achievementText.textContent = t("achievement_unlocked_message_multi", list.length);
  }
  achievementToast.hidden = false;
  if (achievementToastTimer) clearTimeout(achievementToastTimer);
  achievementToastTimer = setTimeout(() => {
    achievementToast.hidden = true;
    achievementToastTimer = null;
  }, 8000);
}

function hideAchievementToast() {
  if (achievementToast) achievementToast.hidden = true;
  if (achievementToastTimer) {
    clearTimeout(achievementToastTimer);
    achievementToastTimer = null;
  }
}

/** Public entry points: core pass plus the post-render/post-load hooks. */
async function loadData() {
  await loadTabData();
  refreshSplitViewBanner();
  detectLanguagesForTabs();
}

function render() {
  renderBuckets();
  injectLanguageBadges();
  setupSummaryObserver();
}

function renderBuckets() {
  closeGroupMenu();
  clearElement(bucketList);
  renderTagFilterChips();

  const searchTerm = searchInput ? searchInput.value.trim().toLowerCase() : settings.search.toLowerCase();
  const minTabsRaw = minTabsInput ? Number(minTabsInput.value) || 1 : Number(settings.minTabs) || 1;
  const viewMode = viewModeSelect ? viewModeSelect.value : settings.viewMode;
  const groupByGroup = viewMode === "group-domain" || viewMode === "group";
  const groupByDomain = viewMode === "group-domain" || viewMode === "domain";
  const sortMode = sortSelect ? sortSelect.value : settings.sortMode;
  const minTabs = groupByGroup || groupByDomain ? minTabsRaw : 1;
  renderActiveFilters();

  if (groupByGroup && groupByDomain) {
    const filteredGroups = [];

    for (const group of currentGroups) {
      const groupMatch = searchTerm ? group.groupTitle.toLowerCase().includes(searchTerm) : true;
      const domainsFiltered = [];

      for (const domainBucket of group.domains) {
        const domainMatch = searchTerm ? domainBucket.domain.toLowerCase().includes(searchTerm) : true;
        const baseTabs = domainBucket.tabs.filter((tab) => passesPinnedFilter(tab) && passesAgeFilter(tab) && passesTagFilter(tab) && passesLangFilter(tab));
        let tabsFiltered = baseTabs;

        if (searchTerm && !groupMatch && !domainMatch) {
          tabsFiltered = baseTabs.filter((tab) => matchesSearch(tab, searchTerm));
        }

        if (tabsFiltered.length < minTabs) continue;
        if (searchTerm && !groupMatch && !domainMatch && tabsFiltered.length === 0) continue;

        const domainLastAccessedMax = tabsFiltered.reduce((max, tab) => Math.max(max, tab.lastAccessed || 0), 0);
        domainsFiltered.push({ ...domainBucket, tabsFiltered, domainLastAccessedMax });
      }

      if (!domainsFiltered.length) continue;

      const groupTotalTabs = domainsFiltered.reduce((sum, db) => sum + db.tabsFiltered.length, 0);
      const groupLastAccessedMax = domainsFiltered.reduce((max, db) => Math.max(max, db.domainLastAccessedMax || 0), 0);
      const sortedDomains = sortByMode(domainsFiltered, sortMode, (i) => i.domain, (i) => i.domainLastAccessedMax || i.lastAccessedMax);

      filteredGroups.push({ ...group, domainsFiltered: sortedDomains, groupTotalTabs, groupLastAccessedMax });
    }

    const sortedGroups = sortByMode(filteredGroups, sortMode, (i) => i.groupTitle, (i) => i.groupLastAccessedMax || i.lastAccessedMax);

    if (!sortedGroups.length) { renderEmpty(searchTerm, minTabs); syncSelectionUI(); return; }
    for (const group of sortedGroups) renderGroupSection(group, group.domainsFiltered, sortMode);
    syncSelectionUI();
    return;
  }

  if (groupByGroup && !groupByDomain) {
    const filteredGroups = [];

    for (const group of currentGroups) {
      const groupMatch = searchTerm ? group.groupTitle.toLowerCase().includes(searchTerm) : true;
      const baseTabs = group.tabs.filter((tab) => passesPinnedFilter(tab) && passesAgeFilter(tab) && passesTagFilter(tab) && passesLangFilter(tab));
      let tabsFiltered = baseTabs;

      if (searchTerm && !groupMatch) {
        tabsFiltered = baseTabs.filter((tab) => matchesSearch(tab, searchTerm));
      }

      if (tabsFiltered.length < minTabs) continue;

      const groupLastAccessedMax = tabsFiltered.reduce((max, tab) => Math.max(max, tab.lastAccessed || 0), 0);
      filteredGroups.push({ ...group, tabsFiltered, groupTotalTabs: tabsFiltered.length, groupLastAccessedMax });
    }

    const sortedGroups = sortByMode(filteredGroups, sortMode, (i) => i.groupTitle, (i) => i.groupLastAccessedMax || i.lastAccessedMax);

    if (!sortedGroups.length) { renderEmpty(searchTerm, minTabs); syncSelectionUI(); return; }
    for (const group of sortedGroups) renderGroupOnlySection(group, group.tabsFiltered, sortMode);
    syncSelectionUI();
    return;
  }

  if (!groupByGroup && groupByDomain) {
    const filteredDomains = [];

    for (const domainBucket of currentDomains) {
      const domainMatch = searchTerm ? domainBucket.domain.toLowerCase().includes(searchTerm) : true;
      const baseTabs = domainBucket.tabs.filter((tab) => passesPinnedFilter(tab) && passesAgeFilter(tab) && passesTagFilter(tab) && passesLangFilter(tab));
      let tabsFiltered = baseTabs;

      if (searchTerm && !domainMatch) {
        tabsFiltered = baseTabs.filter((tab) => matchesSearch(tab, searchTerm));
      }

      if (tabsFiltered.length < minTabs) continue;

      const domainLastAccessedMax = tabsFiltered.reduce((max, tab) => Math.max(max, tab.lastAccessed || 0), 0);
      filteredDomains.push({ ...domainBucket, tabsFiltered, domainLastAccessedMax });
    }

    const sortedDomains = sortByMode(filteredDomains, sortMode, (i) => i.domain, (i) => i.domainLastAccessedMax || i.lastAccessedMax);

    if (!sortedDomains.length) { renderEmpty(searchTerm, minTabs); syncSelectionUI(); return; }
    for (const domainBucket of sortedDomains) renderDomainOnlySection(domainBucket, domainBucket.tabsFiltered, sortMode);
    syncSelectionUI();
    return;
  }

  const tabsFiltered = currentTabs
    .filter((tab) => passesPinnedFilter(tab) && passesAgeFilter(tab) && passesTagFilter(tab) && passesLangFilter(tab))
    .filter((tab) => matchesSearch(tab, searchTerm));

  if (!tabsFiltered.length) { renderEmpty(searchTerm, minTabs); syncSelectionUI(); return; }
  renderFlatTabs(tabsFiltered, sortMode);
  syncSelectionUI();
}

/* ── Multi-select & Bulk Actions ── */

function handleTabSelect(e, tabId) {
  if (e.shiftKey && lastClickedTabId !== null) {
    const allRows = [...bucketList.querySelectorAll("[data-tab-id]")];
    const ids = allRows.map(r => Number(r.dataset.tabId));
    const a = ids.indexOf(lastClickedTabId);
    const b = ids.indexOf(tabId);
    if (a !== -1 && b !== -1) {
      const [start, end] = a < b ? [a, b] : [b, a];
      for (let i = start; i <= end; i++) selectedTabIds.add(ids[i]);
    }
  } else {
    if (selectedTabIds.has(tabId)) selectedTabIds.delete(tabId);
    else selectedTabIds.add(tabId);
  }
  lastClickedTabId = tabId;
  syncSelectionUI();
}

function handleBucketSelect(tabIds) {
  const allSelected = tabIds.every(id => selectedTabIds.has(id));
  for (const id of tabIds) {
    if (allSelected) selectedTabIds.delete(id);
    else selectedTabIds.add(id);
  }
  syncSelectionUI();
}

function syncSelectionUI() {
  bucketList.querySelectorAll("[data-tab-id]").forEach(row => {
    const id = Number(row.dataset.tabId);
    row.classList.toggle("selected", selectedTabIds.has(id));
  });
  updateBulkBar();
  if (selectAllBtn) {
    const allRows = bucketList.querySelectorAll("[data-tab-id]");
    const allSelected = allRows.length > 0 && selectedTabIds.size >= allRows.length;
    selectAllBtn.classList.toggle("active", allSelected);
    selectAllBtn.textContent = allSelected ? t("bulk_deselect") : t("btn_select_all");
  }
}

function updateBulkBar() {
  const bar = document.getElementById("bulk-bar");
  const countEl = document.getElementById("bulk-count");
  if (!bar) return;
  const n = selectedTabIds.size;
  bar.hidden = n === 0;
  if (countEl) countEl.textContent = n === 1 ? t("bulk_selected_tab", n) : t("bulk_selected_tabs", n);
}

function selectAllVisible() {
  bucketList.querySelectorAll("[data-tab-id]").forEach(row => {
    if (row.hidden || row.style.display === "none") return;
    selectedTabIds.add(Number(row.dataset.tabId));
  });
  syncSelectionUI();
}

function deselectAll() {
  selectedTabIds.clear();
  lastClickedTabId = null;
  syncSelectionUI();
}

function bulkClose() {
  const ids = [...selectedTabIds];
  if (!ids.length) return;
  const snapshot = snapshotTabs(ids.map((id) => allTabs.find((tab) => tab.id === id)));
  showUndoToast(ids.length === 1 ? t("closed_n_tabs", ids.length) : t("closed_n_tabs_plural", ids.length), snapshot);
  chrome.tabs.remove(ids, () => { void chrome.runtime.lastError; deselectAll(); loadData(); });
  trackAnalytics("tabsClosedManual", ids.length);
}

function bulkNewWindow() {
  const ids = [...selectedTabIds];
  if (!ids.length) return;
  chrome.windows.create({ tabId: ids[0] }, (win) => {
    if (ids.length > 1) {
      chrome.tabs.move(ids.slice(1), { windowId: win.id, index: -1 }, () => {
        deselectAll();
        loadData();
      });
    } else {
      deselectAll();
      loadData();
    }
  });
}

function bulkGroup() {
  const ids = [...selectedTabIds];
  if (!ids.length) return;
  const tabs = ids.map(id => allTabs.find(t => t.id === id)).filter(Boolean);
  const windowIds = new Set(tabs.map(t => t.windowId));
  if (windowIds.size > 1) {
    // Move all tabs to the first tab's window before grouping
    const targetWin = tabs[0].windowId;
    const toMove = ids.filter(id => { const t = allTabs.find(x => x.id === id); return t && t.windowId !== targetWin; });
    chrome.tabs.move(toMove, { windowId: targetWin, index: -1 }, () => {
      chrome.tabs.group({ tabIds: ids }, () => { deselectAll(); loadData(); });
    });
  } else {
    chrome.tabs.group({ tabIds: ids }, () => { deselectAll(); loadData(); });
  }
}

function bulkSnooze() {
  const ids = [...selectedTabIds];
  for (const id of ids) {
    chrome.runtime.sendMessage({ action: "snooze:create", tabId: id, delay: 3600000 }, () => { void chrome.runtime.lastError; });
  }
  deselectAll();
  loadData();
}

function bulkReadLater() {
  for (const id of selectedTabIds) {
    const tab = allTabs.find(t => t.id === id);
    if (tab) chrome.runtime.sendMessage({ action: "readingQueue:add", url: tab.url, title: tab.title }, () => { void chrome.runtime.lastError; });
  }
  deselectAll();
}

function closeTabs(tabs) {
  const ids = tabs.map((t) => t.id).filter(Boolean);
  if (!ids.length) return;
  showUndoToast(ids.length === 1 ? t("closed_n_tabs", ids.length) : t("closed_n_tabs_plural", ids.length), snapshotTabs(tabs.filter((tab) => tab.id)));
  chrome.tabs.remove(ids, () => { void chrome.runtime.lastError; loadData(); });
  trackAnalytics("tabsClosedManual", ids.length);
}

function closeTab(tab) {
  if (!tab.id) return;
  showUndoToast(t("closed_1_tab"), snapshotTabs([tab]));
  chrome.tabs.remove(tab.id, () => { void chrome.runtime.lastError; loadData(); });
  trackAnalytics("tabsClosedManual", 1);
}

function focusTab(tab) {
  if (!tab.id) return;
  chrome.windows.update(tab.windowId, { focused: true }, () => {
    chrome.tabs.update(tab.id, { active: true });
  });
}

let refreshDeferred = false;

/** True while the user is typing in an inline editor or the filter search. */
function isEditingInline() {
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  return el === searchInput || (el.matches && el.matches(".tab-tag-input, .tab-note-editor"));
}

function scheduleRefresh() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    if (isEditingInline()) { refreshDeferred = true; return; }
    refreshDeferred = false;
    loadData();
  }, 400);
}

document.addEventListener("focusout", () => {
  if (!refreshDeferred) return;
  setTimeout(() => { if (refreshDeferred && !isEditingInline()) scheduleRefresh(); }, 0);
});

const REFRESH_CHANGE_KEYS = ["title", "url", "pinned", "groupId", "discarded", "audible", "mutedInfo"];
function onTabUpdated(tabId, changeInfo) {
  if (!changeInfo) return;
  if (changeInfo.status === "complete" || REFRESH_CHANGE_KEYS.some((k) => k in changeInfo)) scheduleRefresh();
}

async function init() {
  settings = await loadSettings();
  await initI18n();
  normalizeSettings();
  applySettingsToUI();
  // Load annotations BEFORE the first render so rows show their tags
  // immediately rather than flashing in after a roundtrip.
  await loadTabAnnotations();
  await loadSessions();
  loadData();
}

if (scopeSelect) scopeSelect.addEventListener("change", () => { updateSetting("scope", scopeSelect.value); loadData(); });
if (searchInput) searchInput.addEventListener("input", () => { updateSetting("search", searchInput.value); render(); });
if (minTabsInput) minTabsInput.addEventListener("input", () => { const v = Math.max(1, Number(minTabsInput.value) || 1); minTabsInput.value = String(v); updateSetting("minTabs", v); render(); });
if (filterPinnedSelect) filterPinnedSelect.addEventListener("change", () => { updateSetting("filterPinned", filterPinnedSelect.value); render(); });
if (filterAgeInput) filterAgeInput.addEventListener("input", () => { const v = Math.max(0, Number(filterAgeInput.value) || 0); filterAgeInput.value = String(v); updateSetting("filterAgeDays", v); render(); });
if (collapseToggle) collapseToggle.addEventListener("change", () => { updateSetting("collapseSubdomains", !collapseToggle.checked); rebuildBucketsFromFilters(); });
if (viewModeSelect) viewModeSelect.addEventListener("change", () => { updateSetting("viewMode", viewModeSelect.value); rebuildBucketsFromFilters(); });
if (sortSelect) sortSelect.addEventListener("change", () => { updateSetting("sortMode", sortSelect.value); render(); });
if (dupIncludePinnedToggle) dupIncludePinnedToggle.addEventListener("change", () => { updateSetting("duplicatesIncludePinned", dupIncludePinnedToggle.checked); });
if (dupCloseNewestButton) dupCloseNewestButton.addEventListener("click", () => closeAllDuplicates(true));
if (dupCloseOldestButton) dupCloseOldestButton.addEventListener("click", () => closeAllDuplicates(false));
if (saveSessionButton) saveSessionButton.addEventListener("click", () => saveSession());
if (sessionNameInput) sessionNameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") saveSession(); });
if (undoButton) undoButton.addEventListener("click", () => { undoClose(); });
if (undoDismissButton) undoDismissButton.addEventListener("click", hideUndoToast);
if (achievementViewBtn) achievementViewBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "achievements:clearPending" }, () => { void chrome.runtime.lastError; });
  hideAchievementToast();
  window.location.href = "achievements.html";
});
if (achievementDismissButton) achievementDismissButton.addEventListener("click", hideAchievementToast);
if (refreshButton) refreshButton.addEventListener("click", () => loadData());

/* Bulk bar buttons */
const bulkCloseBtn = document.getElementById("bulk-close");
const bulkNewWindowBtn = document.getElementById("bulk-new-window");
const bulkGroupBtn = document.getElementById("bulk-group");
const bulkSnoozeBtn = document.getElementById("bulk-snooze");
const bulkQueueBtn = document.getElementById("bulk-queue");
const bulkDeselectBtn = document.getElementById("bulk-deselect");
const selectAllBtn = document.getElementById("select-all-btn");
const collapseAllBtn = document.getElementById("collapse-all");
const expandAllBtn = document.getElementById("expand-all");

if (bulkCloseBtn) bulkCloseBtn.addEventListener("click", bulkClose);
if (bulkNewWindowBtn) bulkNewWindowBtn.addEventListener("click", bulkNewWindow);
if (bulkGroupBtn) bulkGroupBtn.addEventListener("click", bulkGroup);
if (bulkSnoozeBtn) bulkSnoozeBtn.addEventListener("click", bulkSnooze);
if (bulkQueueBtn) bulkQueueBtn.addEventListener("click", bulkReadLater);
if (bulkDeselectBtn) bulkDeselectBtn.addEventListener("click", deselectAll);
if (selectAllBtn) selectAllBtn.addEventListener("click", () => {
  if (selectAllBtn.classList.contains("active")) { deselectAll(); } else { selectAllVisible(); }
});
if (collapseAllBtn) collapseAllBtn.addEventListener("click", () => {
  bucketList.querySelectorAll("details[open]").forEach(d => d.open = false);
});
if (expandAllBtn) expandAllBtn.addEventListener("click", () => {
  bucketList.querySelectorAll("details:not([open])").forEach(d => d.open = true);
});

/* Delegated tab-row handlers (select / focus / close). Rows are rebuilt on
   every render, so one listener on the container replaces per-row closures. */
if (bucketList) bucketList.addEventListener("click", (e) => {
  const row = e.target.closest("[data-tab-id]");
  if (!row || !bucketList.contains(row)) return;
  const tab = allTabs.find((x) => x.id === Number(row.dataset.tabId));
  if (!tab) return;
  const btn = e.target.closest("button[data-ui='tab-focus'], button[data-ui='tab-close']");
  if (btn && row.contains(btn)) {
    if (btn.dataset.ui === "tab-focus") focusTab(tab); else closeTab(tab);
    return;
  }
  if (e.target.closest("button, a")) return;
  handleTabSelect(e, tab.id);
});

/* Keyboard shortcuts */
const BULK_CLOSE_CONFIRM_THRESHOLD = 5;
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && openGroupMenu) {
    e.preventDefault();
    closeGroupMenu();
    return;
  }
  const target = e.target && e.target.closest ? e.target : document.body;
  if (target.closest("input, select, textarea, [contenteditable]:not([contenteditable=false]), #dashboard-search-shell, [role=dialog], [role=alertdialog]")) return;
  if ((e.ctrlKey || e.metaKey) && e.key === "a") {
    if (target.closest("button, a, summary, [role=button]")) return;
    e.preventDefault();
    selectAllVisible();
  } else if (e.key === "Delete") {
    if (!selectedTabIds.size || e.repeat) return;
    e.preventDefault();
    if (selectedTabIds.size > BULK_CLOSE_CONFIRM_THRESHOLD) {
      const n = selectedTabIds.size;
      confirmInPage({ message: t("confirm_close_n_tabs", n), confirmLabel: t("btn_close_n_tabs", n) })
        .then((ok) => { if (ok) bulkClose(); });
    } else {
      bulkClose();
    }
  } else if (e.key === "Escape") { deselectAll(); }
});

document.addEventListener("click", (event) => {
  if (!openGroupMenu) return;
  if (openGroupMenu.contains(event.target)) return;
  if (openGroupMenuAnchor && openGroupMenuAnchor.contains(event.target)) return;
  closeGroupMenu();
});

chrome.runtime.onMessage.addListener((message) => {
  if (!message) return;
  if (message.type === "achievement:unlocked") {
    showAchievementToast(message.achievements);
  }
});

/* ── Split View Banner ── */

const splitViewBanner = document.getElementById("split-view-banner");

async function refreshSplitViewBanner() {
  if (!splitViewBanner) return;
  if (!settings.featureSplitView) { splitViewBanner.hidden = true; return; }
  try {
    const res = await sendMessageAsync({ type: "splitView:current" });
    const pair = res && res.pair;
    if (!pair || !pair.left || !pair.right) { splitViewBanner.hidden = true; return; }
    splitViewBanner.hidden = false;
    splitViewBanner.innerHTML = "";
    const title = document.createElement("span");
    title.className = "split-view-banner-title";
    title.textContent = t("split_view_banner_title");
    const meta = document.createElement("span");
    meta.className = "split-view-banner-meta";
    meta.textContent = `${pair.left.title || t("untitled")} + ${pair.right.title || t("untitled")}`;
    const actions = document.createElement("div");
    actions.className = "split-view-banner-actions";
    const groupBtn = document.createElement("button");
    groupBtn.textContent = t("split_view_btn_group_pair");
    groupBtn.addEventListener("click", () => {
      chrome.tabs.group({ tabIds: [pair.left.id, pair.right.id] }, () => loadData());
    });
    actions.appendChild(groupBtn);
    splitViewBanner.appendChild(title);
    splitViewBanner.appendChild(meta);
    splitViewBanner.appendChild(actions);
  } catch { splitViewBanner.hidden = true; }
}

/* ── Language Detection & Filter ── */

const langFilterField = document.getElementById("lang-filter-field");
const langFilter = document.getElementById("lang-filter");
let tabLanguages = {};

async function detectLanguagesForTabs() {
  if (!settings.featureLanguageDetection) return;
  const tabIds = allTabs.map(tab => tab.id);
  if (!tabIds.length) return;
  try {
    const result = await sendMessageAsync({ type: "language:detect", tabIds });
    if (result && result.results) tabLanguages = result.results;
    populateLangFilter();
    if (langFilter && langFilter.value) render();
  } catch { /* ignore */ }
}

function populateLangFilter() {
  if (!langFilter || !langFilterField) return;
  const langs = new Set(Object.values(tabLanguages).map(r => r && r.lang).filter(Boolean));
  if (langs.size < 2) {
    langFilterField.hidden = true;
    if (langFilter.value) { langFilter.value = ""; render(); }
    return;
  }
  langFilterField.hidden = false;
  const current = langFilter.value;
  while (langFilter.options.length > 1) langFilter.remove(1);
  for (const lang of [...langs].sort()) {
    const opt = document.createElement("option");
    opt.value = lang;
    opt.textContent = lang.toUpperCase();
    langFilter.appendChild(opt);
  }
  langFilter.value = current || "";
}

if (langFilter) langFilter.addEventListener("change", () => render());

/* ── Tab Summaries (lazy via IntersectionObserver) ── */

let summaryObserver = null;
let tabSummaries = {};
const summaryPending = new Set();

function setupSummaryObserver() {
  if (!settings.aiEnabled || !settings.featureTabSummaries) return;
  if (!summaryObserver) summaryObserver = new IntersectionObserver((entries) => {
    const visibleIds = entries
      .filter(e => e.isIntersecting)
      .map(e => Number(e.target.dataset.tabId))
      .filter(id => id && !tabSummaries[id] && !summaryPending.has(id));
    if (!visibleIds.length) return;
    visibleIds.forEach(id => summaryPending.add(id));
    chrome.runtime.sendMessage({ type: "summarize:batch", tabIds: visibleIds }, (res) => {
      void chrome.runtime.lastError;
      visibleIds.forEach(id => summaryPending.delete(id));
      if (res && res.results) {
        Object.assign(tabSummaries, res.results);
        for (const [id, summary] of Object.entries(res.results)) {
          const row = bucketList.querySelector(`[data-tab-id="${id}"]`);
          if (row && summary) injectSummary(row, summary);
        }
      }
    });
  }, { rootMargin: "100px" });

  // Rows are rebuilt on every render, so drop stale targets then re-observe.
  summaryObserver.disconnect();
  bucketList.querySelectorAll("[data-tab-id]").forEach(row => {
    const id = Number(row.dataset.tabId);
    if (tabSummaries[id]) {
      injectSummary(row, tabSummaries[id]);
    } else {
      summaryObserver.observe(row);
    }
  });
}

function injectSummary(row, summary) {
  if (row.querySelector(".tab-summary")) return;
  const el = document.createElement("span");
  el.className = "tab-summary";
  el.textContent = summary;
  const meta = row.querySelector(".tab-meta-line") || row.querySelector(".tab-meta");
  if (meta) meta.appendChild(el);
}

/* ── Language badges injection ── */

function injectLanguageBadges() {
  if (!settings.featureLanguageDetection) return;
  const userLang = navigator.language.split("-")[0];
  bucketList.querySelectorAll("[data-tab-id]").forEach(row => {
    if (row.querySelector(".lang-badge")) return;
    const id = Number(row.dataset.tabId);
    const info = tabLanguages[id];
    if (!info || !info.lang || info.lang === userLang) return;
    const badge = document.createElement("span");
    badge.className = "lang-badge";
    badge.textContent = info.lang.toUpperCase();
    const titleEl = row.querySelector(".tab-title") || row.querySelector(".domain-title-line");
    if (titleEl) titleEl.appendChild(badge);
  });
}

/* Keep the dashboard in sync when settings change elsewhere (settings page,
   another window, sync). Self-writes are skipped: updateSetting() updates the
   in-memory value first, so the incoming value already matches. */
let settingsRefreshTimer = null;
if (chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const relevant = Object.keys(changes).some((key) =>
      Object.prototype.hasOwnProperty.call(SETTINGS_DEFAULTS, key) &&
      JSON.stringify(changes[key].newValue) !== JSON.stringify(settings[key])
    );
    if (!relevant) return;
    if (settingsRefreshTimer) clearTimeout(settingsRefreshTimer);
    settingsRefreshTimer = setTimeout(async () => {
      settingsRefreshTimer = null;
      const previousLanguage = settings.language;
      settings = await loadSettings();
      if (settings.language !== previousLanguage) await initI18n();
      normalizeSettings();
      applySettingsToUI();
      loadData();
    }, 250);
  });
}

chrome.tabs.onCreated.addListener(scheduleRefresh);
chrome.tabs.onRemoved.addListener(scheduleRefresh);
chrome.tabs.onUpdated.addListener(onTabUpdated);
chrome.tabs.onActivated.addListener(scheduleRefresh);
if (chrome.tabGroups && chrome.tabGroups.onUpdated) chrome.tabGroups.onUpdated.addListener(scheduleRefresh);

/* ── Close localhost / IP tabs button ──
   One-shot dev cleanup. Sends a message to the background which:
     - filters tabs whose hostname is `localhost`, `*.local`, or an IP literal
     - skips pinned tabs
     - removes the rest in a single chrome.tabs.remove call
   The dashboard refreshes via the existing onRemoved listener. */
const closeLocalhostBtn = document.getElementById("close-localhost");
if (closeLocalhostBtn) {
  closeLocalhostBtn.addEventListener("click", async () => {
    closeLocalhostBtn.disabled = true;
    try {
      const before = (await chromeCall((cb) => chrome.tabs.query({}, cb))) || [];
      const res = await chrome.runtime.sendMessage({ type: "tabs:closeLocalAndIpHosts" });
      void chrome.runtime.lastError;
      if (res && res.ok) {
        const after = (await chromeCall((cb) => chrome.tabs.query({}, cb))) || [];
        const liveIds = new Set(after.map((tab) => tab.id));
        const closedTabs = before.filter((tab) => !liveIds.has(tab.id));
        let msg = t(res.closed === 1 ? "closed_localhost_tab" : "closed_localhost_tabs", res.closed);
        if (res.skippedPinned) msg += " " + t("closed_localhost_skipped_pinned", res.skippedPinned);
        showUndoToast(msg, snapshotTabs(closedTabs), closedTabs.length === 0);
      } else {
        showUndoToast(t("close_localhost_failed"), null, true);
      }
    } catch (err) {
      console.warn("[dashboard] close localhost failed", err);
      showUndoToast(t("close_localhost_failed"), null, true);
    } finally {
      closeLocalhostBtn.disabled = false;
    }
  });
}

/* ── Cmd+K dashboard search ──
   Plain-text fuzzy match across title, URL, and group name across every
   open tab. Renders as a floating result list under the search input;
   Enter / click activates the tab via `chrome.tabs.update({active})`
   and focuses its window. Keep dependency-free — no AI, no network.
   See AGENTS.md → "i18n consistency": the input has a data-i18n-placeholder. */

const dashboardSearchShell = document.getElementById("dashboard-search-shell");
const dashboardSearchInput = document.getElementById("dashboard-search");
const dashboardSearchResults = document.getElementById("dashboard-search-results");

function isCmdK(e) {
  // Cmd+K on macOS, Ctrl+K elsewhere. Avoid firing while typing in another field.
  if (e.key !== "k" && e.key !== "K") return false;
  return e.metaKey || e.ctrlKey;
}

let searchReturnFocus = null;

function openSearch() {
  if (!dashboardSearchShell || !dashboardSearchInput) return;
  if (dashboardSearchShell.hidden) searchReturnFocus = document.activeElement;
  dashboardSearchShell.hidden = false;
  dashboardSearchInput.value = "";
  dashboardSearchInput.focus();
  renderDashboardSearchResults("");
}
function closeSearch() {
  if (!dashboardSearchShell) return;
  const wasOpen = !dashboardSearchShell.hidden;
  dashboardSearchShell.hidden = true;
  if (dashboardSearchInput) dashboardSearchInput.removeAttribute("aria-activedescendant");
  if (dashboardSearchResults) while (dashboardSearchResults.firstChild) dashboardSearchResults.removeChild(dashboardSearchResults.firstChild);
  if (wasOpen && searchReturnFocus && searchReturnFocus.focus && document.contains(searchReturnFocus)) {
    searchReturnFocus.focus();
  }
  searchReturnFocus = null;
}

/**
 * Tiny scorer: tokenises the query on whitespace and adds points for each
 * token that appears as a substring of title / URL / group title.
 * Title hits weigh more than URL hits because that's typically what the
 * user is recalling. Returns a score (higher = better match) or 0 for
 * "doesn't match all tokens" (which the caller filters out).
 */
function scoreSearchHit(tab, tokens, groupTitleByTabId) {
  const title = (tab.title || "").toLowerCase();
  const url = (tab.url || tab.pendingUrl || "").toLowerCase();
  const groupTitle = (groupTitleByTabId.get(tab.id) || "").toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    let hit = false;
    if (title.includes(tok)) { score += 3; hit = true; }
    if (url.includes(tok)) { score += 1; hit = true; }
    if (groupTitle.includes(tok)) { score += 2; hit = true; }
    if (!hit) return 0;  // every token must match somewhere
  }
  // Tiny activeness bonus so two equal-scoring tabs prefer the more recent.
  if (tab.lastAccessed) score += Math.min(1, tab.lastAccessed / 1e13);
  return score;
}

async function renderDashboardSearchResults(query) {
  if (!dashboardSearchResults) return;
  while (dashboardSearchResults.firstChild) dashboardSearchResults.removeChild(dashboardSearchResults.firstChild);
  if (dashboardSearchInput) dashboardSearchInput.removeAttribute("aria-activedescendant");
  const q = (query || "").trim().toLowerCase();
  if (!q) return;
  const tokens = q.split(/\s+/).filter(Boolean);
  const tabs = await chrome.tabs.query({});
  const groups = chrome.tabGroups
    ? await new Promise((res) => chrome.tabGroups.query({}, res))
    : [];
  const groupById = new Map(groups.map(g => [g.id, g.title || ""]));
  const groupTitleByTabId = new Map(tabs.map(t => [t.id, groupById.get(t.groupId) || ""]));
  const scored = tabs
    .map(t => ({ tab: t, score: scoreSearchHit(t, tokens, groupTitleByTabId) }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  if (!scored.length) {
    const empty = document.createElement("div");
    empty.className = "dashboard-search-empty";
    empty.textContent = t("search_no_matches");
    dashboardSearchResults.appendChild(empty);
    return;
  }

  scored.forEach(({ tab }, idx) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "dashboard-search-row";
    row.setAttribute("role", "option");
    row.id = "dashboard-search-option-" + idx;
    row.tabIndex = -1;
    row.dataset.tabId = String(tab.id);
    row.dataset.windowId = String(tab.windowId);
    if (idx === 0) {
      row.classList.add("focused");
      row.setAttribute("aria-selected", "true");
      if (dashboardSearchInput) dashboardSearchInput.setAttribute("aria-activedescendant", row.id);
    } else {
      row.setAttribute("aria-selected", "false");
    }

    const titleEl = document.createElement("div");
    titleEl.className = "dashboard-search-title";
    titleEl.textContent = tab.title || t("untitled");
    row.appendChild(titleEl);

    const urlEl = document.createElement("div");
    urlEl.className = "dashboard-search-url";
    urlEl.textContent = tab.url || tab.pendingUrl || "";
    row.appendChild(urlEl);

    row.addEventListener("click", () => activateSearchHit(tab));
    dashboardSearchResults.appendChild(row);
  });
}

async function activateSearchHit(tab) {
  try {
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  } catch (err) {
    console.warn("[search] activate failed", err);
  }
  closeSearch();
}

if (dashboardSearchInput) {
  dashboardSearchInput.addEventListener("input", () => renderDashboardSearchResults(dashboardSearchInput.value));
  dashboardSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeSearch(); return; }
    if (e.key === "Tab") {
      // Trap focus: the input is the only tabbable control in the dialog.
      e.preventDefault();
      return;
    }
    if (e.key === "Enter") {
      const focused = dashboardSearchResults && dashboardSearchResults.querySelector(".focused");
      if (focused) {
        const tabId = Number(focused.dataset.tabId);
        const windowId = Number(focused.dataset.windowId);
        activateSearchHit({ id: tabId, windowId });
      }
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const rows = dashboardSearchResults ? Array.from(dashboardSearchResults.querySelectorAll(".dashboard-search-row")) : [];
      if (!rows.length) return;
      const currentIdx = rows.findIndex(r => r.classList.contains("focused"));
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const nextIdx = Math.max(0, Math.min(rows.length - 1, (currentIdx < 0 ? 0 : currentIdx) + delta));
      rows.forEach(r => {
        r.classList.remove("focused");
        r.setAttribute("aria-selected", "false");
      });
      rows[nextIdx].classList.add("focused");
      rows[nextIdx].setAttribute("aria-selected", "true");
      dashboardSearchInput.setAttribute("aria-activedescendant", rows[nextIdx].id);
      rows[nextIdx].scrollIntoView({ block: "nearest" });
    }
  });
}

document.addEventListener("keydown", (e) => {
  if (isCmdK(e)) {
    // Don't hijack Cmd+K when the user is typing in some other field.
    if (e.target === dashboardSearchInput) return;
    e.preventDefault();
    openSearch();
  }
  if (e.key === "Escape" && dashboardSearchShell && !dashboardSearchShell.hidden) {
    closeSearch();
  }
});

init();
