const STORAGE_KEYS = {
  sessions: "tabOrganizerSessions"
};
const SNOOZE_KEY = "tabulaSnoozes";
const ANALYTICS_KEY = "tabulaAnalytics";
const ANALYTICS_HISTORY_KEY = "tabulaAnalyticsHistory";
// Canonical export/import key lists live in settings.js (getExportKeys).
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const sessionNameInput = document.getElementById("session-name");
const saveSessionButton = document.getElementById("save-session");
const sessionList = document.getElementById("session-list");
const focusExistingToggle = document.getElementById("focus-existing-enabled");
const focusMatchModeSelect = document.getElementById("focus-match-mode");
const focusIncludePinnedToggle = document.getElementById("focus-include-pinned");
const dupAutoToggle = document.getElementById("dup-auto-enabled");
const dupAutoIncludePinnedToggle = document.getElementById("dup-auto-include-pinned");
const dupMatchModeSelect = document.getElementById("dup-match-mode");
const dupIncludePinnedToggle = document.getElementById("dup-include-pinned");
const dupCloseNewestButton = document.getElementById("dup-close-newest");
const dupCloseOldestButton = document.getElementById("dup-close-oldest");
const dupList = document.getElementById("dup-list");
const snoozeHoursInput = document.getElementById("snooze-hours");
const snoozeTabButton = document.getElementById("snooze-tab");
const snoozeWindowButton = document.getElementById("snooze-window");
const snoozeList = document.getElementById("snooze-list");
const oldTabsEnabledToggle = document.getElementById("old-tabs-enabled");
const oldTabsDaysInput = document.getElementById("old-tabs-days");
const oldTabsTitleInput = document.getElementById("old-tabs-title");
const oldTabsColorSelect = document.getElementById("old-tabs-color");
const oldTabsCollapseToggle = document.getElementById("old-tabs-collapse");
const oldTabsDiscardToggle = document.getElementById("old-tabs-discard");
const oldTabsIncludePinnedToggle = document.getElementById("old-tabs-include-pinned");
const oldTabsRunButton = document.getElementById("old-tabs-run");
const closeOldEnabledToggle = document.getElementById("close-old-enabled");
const closeOldDaysInput = document.getElementById("close-old-days");
const closeOldIncludePinnedToggle = document.getElementById("close-old-include-pinned");
const closeOldExcludeInput = document.getElementById("close-old-exclude");
const closeOldRunButton = document.getElementById("close-old-run");
const readLaterCloseTabToggle = document.getElementById("read-later-close-tab");
const autoSortDomainToggle = document.getElementById("auto-sort-domain-enabled");
const autoGroupEnabledToggle = document.getElementById("auto-group-enabled");
const autoGroupAddButton = document.getElementById("auto-group-add");
const autoGroupApplyButton = document.getElementById("auto-group-apply");
const autoGroupList = document.getElementById("auto-group-list");
const analyticsList = document.getElementById("analytics-list");
const analyticsEnabledToggle = document.getElementById("analytics-enabled");
const analyticsResetButton = document.getElementById("analytics-reset");
const exportButton = document.getElementById("export-data");
const importInput = document.getElementById("import-data");
const importButton = document.getElementById("import-data-button");
const achievementDateStyleSelect = document.getElementById("achievement-date-style");
const achievementDateFormatSelect = document.getElementById("achievement-date-format");
const achievementDateClockSelect = document.getElementById("achievement-date-clock");
const achievementDatePreview = document.getElementById("achievement-date-preview");

let settings = { ...SETTINGS_DEFAULTS };

function tOr(key, fallback) {
  const value = t(key);
  return value === key ? fallback : value;
}

function formatTabsWithDetail(count, detail, singularKey, pluralKey) {
  return t(count === 1 ? singularKey : pluralKey, count, detail);
}

function formatRelativeSampleTime(timestamp) {
  const now = Date.now();
  const diffSeconds = Math.round((timestamp - now) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  const rtf = typeof Intl !== "undefined" && Intl.RelativeTimeFormat
    ? new Intl.RelativeTimeFormat(settings.language || undefined, { numeric: "auto" })
    : null;

  const units = [
    { unit: "second", limit: 60, div: 1 },
    { unit: "minute", limit: 3600, div: 60 },
    { unit: "hour", limit: 86400, div: 3600 },
    { unit: "day", limit: 604800, div: 86400 },
    { unit: "week", limit: 2629800, div: 604800 },
    { unit: "month", limit: 31557600, div: 2629800 },
    { unit: "year", limit: Infinity, div: 31557600 }
  ];

  for (const entry of units) {
    if (absSeconds < entry.limit) {
      const value = Math.round(diffSeconds / entry.div);
      if (rtf) return rtf.format(value, entry.unit);
      const suffix = value < 0 ? "ago" : "from now";
      return `${Math.abs(value)} ${entry.unit}${Math.abs(value) === 1 ? "" : "s"} ${suffix}`;
    }
  }
  return "";
}

function formatAbsoluteSampleTime(timestamp, format, clock) {
  const dt = new Date(timestamp);
  if (Number.isNaN(dt.getTime())) return "";
  const resolvedClock = clock || "24h";
  if (format === "locale") {
    return dt.toLocaleString(settings.language || undefined, { hour12: resolvedClock === "12h" });
  }
  const pad = (value) => String(value).padStart(2, "0");
  const year = dt.getFullYear();
  const month = pad(dt.getMonth() + 1);
  const day = pad(dt.getDate());
  const minute = pad(dt.getMinutes());
  let hour = dt.getHours();
  let time = "";

  if (resolvedClock === "12h") {
    const period = hour >= 12 ? "PM" : "AM";
    hour = hour % 12;
    if (hour === 0) hour = 12;
    time = `${hour}:${minute} ${period}`;
  } else {
    time = `${pad(hour)}:${minute}`;
  }

  if (format === "dmy") return `${day}/${month}/${year} ${time}`;
  if (format === "ymd") return `${year}-${month}-${day} ${time}`;
  return `${month}/${day}/${year} ${time}`;
}

function updateAchievementDatePreview() {
  if (!achievementDatePreview) return;
  const style = settings.achievementsDateStyle || "relative";
  const format = settings.achievementsDateFormat || "locale";
  const clock = settings.achievementsDateClock || "24h";
  const sample = Date.now() - 2 * 60 * 60 * 1000 - 15 * 60 * 1000;
  const preview = style === "relative"
    ? formatRelativeSampleTime(sample)
    : formatAbsoluteSampleTime(sample, format, clock);
  const label = t("achievement_date_preview", preview);
  achievementDatePreview.textContent = label === "achievement_date_preview"
    ? `Preview: ${preview}`
    : label;
}

function normalizeLocalizedDefaults() {
  const defaultOldTabsTitle = SETTINGS_DEFAULTS.oldTabsGroupTitle;
  const localizedOldTabsTitle = t("default_old_tabs_group");
  if (localizedOldTabsTitle === "default_old_tabs_group") return;
  if (!settings.oldTabsGroupTitle || settings.oldTabsGroupTitle === defaultOldTabsTitle) {
    if (settings.oldTabsGroupTitle !== localizedOldTabsTitle) {
      settings.oldTabsGroupTitle = localizedOldTabsTitle;
      saveSettings({ oldTabsGroupTitle: localizedOldTabsTitle });
    }
  }
}

function getSupportedLocales() {
  if (typeof SUPPORTED_LOCALES !== "undefined" && Array.isArray(SUPPORTED_LOCALES)) {
    return SUPPORTED_LOCALES;
  }
  return [
    { code: "en-US", base: "en" },
    { code: "fr-FR", base: "fr" },
    { code: "ar-SA", base: "ar" }
  ];
}

function formatLocaleLabel(code) {
  if (!code) return "";
  const displayLocale = typeof normalizeLocale === "function"
    ? normalizeLocale(settings.language || (typeof getDefaultLocale === "function" ? getDefaultLocale() : "en-US"))
    : (settings.language || "en-US");
  let label = code;
  if (typeof Intl !== "undefined" && Intl.DisplayNames) {
    const parts = code.split("-");
    const language = parts[0];
    const region = parts[1];
    const langNames = new Intl.DisplayNames([displayLocale], { type: "language" });
    const regionNames = new Intl.DisplayNames([displayLocale], { type: "region" });
    const langLabel = langNames.of(language);
    const regionLabel = region ? regionNames.of(region) : "";
    if (langLabel) {
      label = regionLabel ? `${langLabel} (${regionLabel})` : langLabel;
    }
  }
  return `${label} — ${code}`;
}

function renderLanguageOptions() {
  const languageSelect = document.getElementById("language-select");
  if (!languageSelect) return;
  const locales = getSupportedLocales();
  languageSelect.textContent = "";
  for (const locale of locales) {
    const option = document.createElement("option");
    option.value = locale.code;
    option.textContent = formatLocaleLabel(locale.code);
    languageSelect.appendChild(option);
  }
  const resolved = typeof resolveLocale === "function"
    ? resolveLocale(settings.language)
    : (settings.language || "en-US");
  languageSelect.value = resolved;
}

function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => resolve(response));
  });
}

function trackAnalytics(key, delta = 1) {
  sendMessage({ type: "analytics:increment", key, delta });
}

function suppressAutoRules(tabIds) {
  const ids = (tabIds || []).filter(Boolean);
  if (!ids.length) return;
  sendMessage({ type: "tabs:suppress", tabIds: ids });
}

function updateSetting(key, value) {
  settings[key] = value;
  saveSettings({ [key]: value });
}

function applySettingsToUI() {
  if (focusExistingToggle) focusExistingToggle.checked = settings.focusExistingEnabled;
  if (focusMatchModeSelect) focusMatchModeSelect.value = settings.focusExistingMatchMode;
  if (focusIncludePinnedToggle)
    focusIncludePinnedToggle.checked = settings.focusExistingIncludePinned;
  if (dupAutoToggle) dupAutoToggle.checked = settings.duplicatesAutoCloseEnabled;
  if (dupAutoIncludePinnedToggle)
    dupAutoIncludePinnedToggle.checked = settings.duplicatesAutoCloseIncludePinned;
  if (dupMatchModeSelect) dupMatchModeSelect.value = settings.duplicatesMatchMode;
  dupIncludePinnedToggle.checked = settings.duplicatesIncludePinned;
  if (snoozeHoursInput) snoozeHoursInput.value = String(settings.snoozeDefaultHours || 24);
  if (oldTabsEnabledToggle) oldTabsEnabledToggle.checked = settings.oldTabsEnabled;
  if (oldTabsDaysInput) oldTabsDaysInput.value = String(settings.oldTabsDays);
  if (oldTabsTitleInput) {
    const defaultOldTabsTitle = SETTINGS_DEFAULTS.oldTabsGroupTitle;
    const localizedOldTabsTitle = t("default_old_tabs_group");
    const title = settings.oldTabsGroupTitle;
    oldTabsTitleInput.value = !title || title === defaultOldTabsTitle ? localizedOldTabsTitle : title;
  }
  if (oldTabsColorSelect) oldTabsColorSelect.value = settings.oldTabsGroupColor || "grey";
  if (oldTabsCollapseToggle) oldTabsCollapseToggle.checked = settings.oldTabsCollapse;
  if (oldTabsDiscardToggle) oldTabsDiscardToggle.checked = settings.oldTabsDiscard;
  if (oldTabsIncludePinnedToggle)
    oldTabsIncludePinnedToggle.checked = settings.oldTabsIncludePinned;
  if (closeOldEnabledToggle) closeOldEnabledToggle.checked = settings.closeOldTabsEnabled;
  if (closeOldDaysInput) closeOldDaysInput.value = String(settings.closeOldTabsDays);
  if (closeOldIncludePinnedToggle)
    closeOldIncludePinnedToggle.checked = settings.closeOldTabsIncludePinned;
  if (closeOldExcludeInput)
    closeOldExcludeInput.value = settings.closeOldTabsExcludeDomains;
  if (readLaterCloseTabToggle) readLaterCloseTabToggle.checked = settings.readLaterCloseTab;
  if (autoSortDomainToggle) autoSortDomainToggle.checked = settings.autoSortByDomainEnabled;
  if (autoGroupEnabledToggle) autoGroupEnabledToggle.checked = settings.autoGroupEnabled;
  if (analyticsEnabledToggle) analyticsEnabledToggle.checked = settings.analyticsEnabled;
  if (achievementDateStyleSelect) achievementDateStyleSelect.value = settings.achievementsDateStyle || "relative";
  if (achievementDateFormatSelect) achievementDateFormatSelect.value = settings.achievementsDateFormat || "locale";
  if (achievementDateClockSelect) achievementDateClockSelect.value = settings.achievementsDateClock || "24h";
  if (achievementDateFormatSelect) {
    const isRelative = (settings.achievementsDateStyle || "relative") === "relative";
    achievementDateFormatSelect.disabled = isRelative;
    if (achievementDateClockSelect) achievementDateClockSelect.disabled = isRelative;
  }
  updateAchievementDatePreview();
}

function migrateLegacyCleanup() {
  if (settings.closeOldTabsEnabled) return false;
  if (!settings.cleanupEnabled) return false;
  settings.closeOldTabsEnabled = settings.cleanupEnabled;
  settings.closeOldTabsDays = settings.cleanupDays;
  settings.closeOldTabsIncludePinned = settings.cleanupIncludePinned;
  settings.closeOldTabsExcludeDomains = settings.cleanupExcludeDomains;
  settings.cleanupEnabled = false;
  saveSettings({
    closeOldTabsEnabled: settings.closeOldTabsEnabled,
    closeOldTabsDays: settings.closeOldTabsDays,
    closeOldTabsIncludePinned: settings.closeOldTabsIncludePinned,
    closeOldTabsExcludeDomains: settings.closeOldTabsExcludeDomains,
    cleanupEnabled: false
  });
  return true;
}

function normalizeAutoGroupRules() {
  const rules = Array.isArray(settings.autoGroupRules) ? settings.autoGroupRules : [];
  let changed = false;
  const seed = Date.now();
  const normalized = rules.map((rule, index) => {
    const next = { ...rule };
    if (!next.id) {
      next.id = `${seed}-${index}`;
      changed = true;
    }
    if (next.groupColor == null) {
      next.groupColor = "grey";
      changed = true;
    }
    if (next.enabled == null) {
      next.enabled = true;
      changed = true;
    }
    if (next.collapse == null) {
      next.collapse = false;
      changed = true;
    }
    return next;
  });

  if (changed) {
    settings.autoGroupRules = normalized;
    saveSettings({ autoGroupRules: normalized });
  }
}

async function loadSessions() {
  const sessions = await getLocal(STORAGE_KEYS.sessions, []);
  renderSessions(Array.isArray(sessions) ? sessions : []);
}

function renderSessions(sessions) {
  clearElement(sessionList);
  if (!sessions.length) {
    sessionList.appendChild(
      createEmptyState("\u{1F4BE}", t("empty_no_sessions"), t("empty_no_sessions_hint"))
    );
    return;
  }

  const sorted = sessions.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  for (const session of sorted) {
    const item = document.createElement("div");
    item.className = "panel-item";

    const meta = document.createElement("div");
    const title = session.name || t("untitled");
    const count = session.tabs ? session.tabs.length : 0;
    const created = formatDateTime(session.createdAt);
    const titleEl = document.createElement("div");
    titleEl.textContent = title;
    const subtitle = document.createElement("div");
    subtitle.className = "panel-item-meta";
    subtitle.textContent = formatTabsWithDetail(count, created, "tab_with_date", "tabs_with_date");
    meta.appendChild(titleEl);
    meta.appendChild(subtitle);

    const actions = document.createElement("div");
    actions.className = "tab-actions";

    const restoreBtn = document.createElement("button");
    restoreBtn.textContent = t("btn_restore");
    restoreBtn.setAttribute("data-tooltip", t("tooltip_restore_session"));
    restoreBtn.addEventListener("click", () => restoreSession(session));

    const deleteBtn = document.createElement("button");
    deleteBtn.textContent = t("btn_delete");
    deleteBtn.setAttribute("data-tooltip", t("tooltip_delete_session"));
    deleteBtn.addEventListener("click", () => deleteSession(session.id));

    actions.appendChild(restoreBtn);
    actions.appendChild(deleteBtn);

    item.appendChild(meta);
    item.appendChild(actions);
    sessionList.appendChild(item);
  }
}

async function saveSession() {
  const name = sessionNameInput.value.trim();
  const sessionName = name || t("session_default_name", new Date().toLocaleString());

  const [tabs, groups] = await Promise.all([
    tabsQuery({}),
    tabGroupsQuery({})
  ]);

  const groupsMeta = {};
  for (const group of groups) {
    groupsMeta[String(group.id)] = {
      title: group.title || t("untitled_group"),
      color: group.color || "grey"
    };
  }

  const tabsSorted = tabs.slice().sort((a, b) => {
    if (a.windowId !== b.windowId) return a.windowId - b.windowId;
    return (a.index || 0) - (b.index || 0);
  });

  const tabsPayload = tabsSorted.map((tab) => ({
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
    tabs: tabsPayload,
    groups: groupsMeta
  };

  const sessions = await getLocal(STORAGE_KEYS.sessions, []);
  const nextSessions = [session, ...(Array.isArray(sessions) ? sessions : [])];
  await setLocal(STORAGE_KEYS.sessions, nextSessions);
  sessionNameInput.value = "";
  renderSessions(nextSessions);
  log("session:saved", { id: session.id, count: tabsPayload.length });
  trackAnalytics("sessionsSaved", tabsPayload.length);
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
      await updateTab(firstTab.id, { pinned: true });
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
    const groupId = typeof item.data.groupId === "number" ? item.data.groupId : -1;
    if (groupId < 0) continue;
    const groupInfo = session.groups ? session.groups[String(groupId)] : null;
    const key = groupInfo ? `${groupInfo.title}::${groupInfo.color}` : String(groupId);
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
      log("session:group-failed", { error: err });
    }
  }

  const activeItem = createdTabs.find((item) => item.data.active);
  if (activeItem) {
    await updateTab(activeItem.tab.id, { active: true });
  }

  log("session:restored", { id: session.id, tabs: createdTabs.length });
  trackAnalytics("sessionsRestored", createdTabs.length);
}

async function deleteSession(sessionId) {
  const sessions = await getLocal(STORAGE_KEYS.sessions, []);
  const nextSessions = (Array.isArray(sessions) ? sessions : []).filter(
    (session) => session.id !== sessionId
  );
  await setLocal(STORAGE_KEYS.sessions, nextSessions);
  renderSessions(nextSessions);
  log("session:deleted", { id: sessionId });
}

function buildDuplicateGroups(tabs) {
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

async function renderDuplicates() {
  clearElement(dupList);

  const tabs = await tabsQuery({});
  const filteredTabs = dupIncludePinnedToggle.checked
    ? tabs
    : tabs.filter((tab) => !tab.pinned);

  const groups = buildDuplicateGroups(filteredTabs);

  if (!groups.length) {
    dupList.appendChild(
      createEmptyState("\u2728", t("empty_no_duplicates"), t("empty_no_duplicates_hint"))
    );
    return;
  }

  for (const group of groups) {
    const item = document.createElement("div");
    item.className = "panel-item";

    const meta = document.createElement("div");
    const domain = getDomainFromUrl(group.key, { collapseSubdomains: false });
    const count = group.tabs.length;
    const title = document.createElement("div");
    title.textContent = domain;
    const subtitle = document.createElement("div");
    subtitle.className = "panel-item-meta";
    subtitle.textContent = formatTabsWithDetail(count, group.key, "tab_with_url", "tabs_with_url");
    meta.appendChild(title);
    meta.appendChild(subtitle);

    const actions = document.createElement("div");
    actions.className = "tab-actions";

    const closeNewest = document.createElement("button");
    closeNewest.textContent = t("btn_keep_newest");
    closeNewest.className = "btn-danger";
    closeNewest.setAttribute("data-tooltip", t("tooltip_keep_newest_group"));
    closeNewest.addEventListener("click", () => closeDuplicateGroup(group, true));

    const closeOldest = document.createElement("button");
    closeOldest.textContent = t("btn_keep_oldest");
    closeOldest.className = "btn-danger";
    closeOldest.setAttribute("data-tooltip", t("tooltip_keep_oldest_group"));
    closeOldest.addEventListener("click", () => closeDuplicateGroup(group, false));

    actions.appendChild(closeNewest);
    actions.appendChild(closeOldest);

    item.appendChild(meta);
    item.appendChild(actions);
    dupList.appendChild(item);
  }
}

function closeDuplicateGroup(group, keepNewest) {
  const sorted = group.tabs.slice().sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
  const keep = keepNewest ? sorted[sorted.length - 1] : sorted[0];
  const toClose = sorted.filter((tab) => tab !== keep);
  const filteredClose = dupIncludePinnedToggle.checked
    ? toClose
    : toClose.filter((tab) => !tab.pinned);
  if (!filteredClose.length) return;
  chrome.tabs.remove(filteredClose.map((tab) => tab.id));
  renderDuplicates();
  trackAnalytics("duplicatesClosedManual", filteredClose.length);
}

async function closeAllDuplicates(keepNewest) {
  const tabs = await tabsQuery({});
  const filteredTabs = dupIncludePinnedToggle.checked
    ? tabs
    : tabs.filter((tab) => !tab.pinned);

  const groups = buildDuplicateGroups(filteredTabs);
  const toClose = [];

  for (const group of groups) {
    const sorted = group.tabs.slice().sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
    const keep = keepNewest ? sorted[sorted.length - 1] : sorted[0];
    for (const tab of sorted) {
      if (tab === keep) continue;
      if (!dupIncludePinnedToggle.checked && tab.pinned) continue;
      toClose.push(tab);
    }
  }

  if (!toClose.length) return;
  chrome.tabs.remove(toClose.map((tab) => tab.id));
  renderDuplicates();
  trackAnalytics("duplicatesClosedManual", toClose.length);
}

async function loadSnoozes() {
  const response = await sendMessage({ type: "snooze:list" });
  if (!response || !response.ok) {
    clearElement(snoozeList);
    return;
  }
  renderSnoozes(response.snoozes || []);
}

function renderSnoozes(snoozes) {
  clearElement(snoozeList);
  if (!snoozes.length) {
    snoozeList.appendChild(
      createEmptyState("\u{1F4A4}", t("empty_no_snoozes"), t("empty_no_snoozes_hint"))
    );
    return;
  }

  const sorted = snoozes.slice().sort((a, b) => (a.restoreAt || 0) - (b.restoreAt || 0));
  for (const snooze of sorted) {
    const item = document.createElement("div");
    item.className = "panel-item";

    const meta = document.createElement("div");
    const title = document.createElement("div");
    const count = Array.isArray(snooze.tabs) ? snooze.tabs.length : 0;
    title.textContent = (count === 1 ? t("snooze_info", count, snooze.restoreAt ? new Date(snooze.restoreAt).toLocaleString() : t("unknown")) : t("snooze_info_plural", count, snooze.restoreAt ? new Date(snooze.restoreAt).toLocaleString() : t("unknown")));
    const subtitle = document.createElement("div");
    subtitle.className = "panel-item-meta";
    subtitle.textContent = snooze.id;
    meta.appendChild(title);
    meta.appendChild(subtitle);

    const actions = document.createElement("div");
    actions.className = "tab-actions";
    const restoreBtn = document.createElement("button");
    restoreBtn.textContent = t("btn_restore_now");
    restoreBtn.setAttribute("data-tooltip", t("tooltip_restore_snooze"));
    restoreBtn.addEventListener("click", async () => {
      await sendMessage({ type: "snooze:restore", id: snooze.id });
      loadSnoozes();
    });
    const deleteBtn = document.createElement("button");
    deleteBtn.textContent = t("btn_delete");
    deleteBtn.setAttribute("data-tooltip", t("tooltip_delete_snooze"));
    deleteBtn.addEventListener("click", async () => {
      await sendMessage({ type: "snooze:delete", id: snooze.id });
      loadSnoozes();
    });
    actions.appendChild(restoreBtn);
    actions.appendChild(deleteBtn);

    item.appendChild(meta);
    item.appendChild(actions);
    snoozeList.appendChild(item);
  }
}

async function createSnooze(scope) {
  const hours = Math.max(1, Number(snoozeHoursInput.value) || 1);
  snoozeHoursInput.value = String(hours);
  await sendMessage({ type: "snooze:create", scope, hours });
  loadSnoozes();
}

function ensureRuleId(rule) {
  if (rule.id) return rule;
  return { ...rule, id: String(Date.now()) };
}

function renderAutoGroupRules() {
  clearElement(autoGroupList);
  const rules = Array.isArray(settings.autoGroupRules) ? settings.autoGroupRules : [];

  if (!rules.length) {
    autoGroupList.appendChild(
      createEmptyState("\u{1F4CB}", t("empty_no_rules"), t("empty_no_rules_hint"))
    );
    return;
  }

  for (const rule of rules) {
    const item = document.createElement("div");
    item.className = "panel-item rule-item";

    const fields = document.createElement("div");
    fields.className = "rule-fields";

    const enabled = document.createElement("label");
    enabled.className = "field toggle";
    const enabledInput = document.createElement("input");
    enabledInput.type = "checkbox";
    enabledInput.checked = !!rule.enabled;
    enabledInput.addEventListener("change", () => updateRule(rule.id, { enabled: enabledInput.checked }));
    enabled.appendChild(enabledInput);
    enabled.appendChild(document.createTextNode(t("label_enabled")));

    const domain = document.createElement("label");
    domain.className = "field";
    domain.textContent = t("label_domain");
    const domainInput = document.createElement("input");
    domainInput.type = "text";
    domainInput.value = rule.domain || "";
    domainInput.addEventListener("input", () => updateRule(rule.id, { domain: domainInput.value }));
    domain.appendChild(domainInput);

    const path = document.createElement("label");
    path.className = "field";
    path.textContent = t("label_path_contains");
    const pathInput = document.createElement("input");
    pathInput.type = "text";
    pathInput.value = rule.pathContains || "";
    pathInput.addEventListener("input", () => updateRule(rule.id, { pathContains: pathInput.value }));
    path.appendChild(pathInput);

    const name = document.createElement("label");
    name.className = "field";
    name.textContent = t("label_group_name");
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.value = rule.groupTitle || "";
    nameInput.addEventListener("input", () => updateRule(rule.id, { groupTitle: nameInput.value }));
    name.appendChild(nameInput);

    const color = document.createElement("label");
    color.className = "field";
    color.textContent = t("label_color");
    const colorSelect = document.createElement("select");
    ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"].forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = tOr(`opt_${value}`, value);
      colorSelect.appendChild(option);
    });
    colorSelect.value = rule.groupColor || "grey";
    colorSelect.addEventListener("change", () => updateRule(rule.id, { groupColor: colorSelect.value }));
    color.appendChild(colorSelect);

    const collapse = document.createElement("label");
    collapse.className = "field toggle";
    const collapseInput = document.createElement("input");
    collapseInput.type = "checkbox";
    collapseInput.checked = !!rule.collapse;
    collapseInput.addEventListener("change", () => updateRule(rule.id, { collapse: collapseInput.checked }));
    collapse.appendChild(collapseInput);
    collapse.appendChild(document.createTextNode(t("label_collapse")));

    fields.appendChild(enabled);
    fields.appendChild(domain);
    fields.appendChild(path);
    fields.appendChild(name);
    fields.appendChild(color);
    fields.appendChild(collapse);

    const actions = document.createElement("div");
    actions.className = "tab-actions";
    const removeBtn = document.createElement("button");
    removeBtn.textContent = t("btn_remove");
    removeBtn.className = "btn-danger";
    removeBtn.setAttribute("data-tooltip", t("tooltip_remove_rule"));
    removeBtn.addEventListener("click", () => removeRule(rule.id));
    actions.appendChild(removeBtn);

    item.appendChild(fields);
    item.appendChild(actions);
    autoGroupList.appendChild(item);
  }
}

function updateRule(ruleId, patch) {
  const rules = Array.isArray(settings.autoGroupRules) ? settings.autoGroupRules : [];
  const next = rules.map((rule) => (rule.id === ruleId ? { ...rule, ...patch } : rule));
  settings.autoGroupRules = next;
  saveSettings({ autoGroupRules: next });
}

function addRule() {
  const rules = Array.isArray(settings.autoGroupRules) ? settings.autoGroupRules : [];
  const rule = ensureRuleId({
    id: String(Date.now()),
    enabled: true,
    domain: "",
    pathContains: "",
    groupTitle: "",
    groupColor: "grey",
    collapse: false
  });
  const next = [rule, ...rules];
  settings.autoGroupRules = next;
  saveSettings({ autoGroupRules: next });
  renderAutoGroupRules();
}

function removeRule(ruleId) {
  const rules = Array.isArray(settings.autoGroupRules) ? settings.autoGroupRules : [];
  const next = rules.filter((rule) => rule.id !== ruleId);
  settings.autoGroupRules = next;
  saveSettings({ autoGroupRules: next });
  renderAutoGroupRules();
}

async function renderAnalytics() {
  const data = await chrome.storage.local.get({ [ANALYTICS_KEY]: {} });
  const analytics = data[ANALYTICS_KEY] || {};
  clearElement(analyticsList);

  const entries = Object.entries(analytics).filter(([key]) => key !== "updatedAt");
  if (!entries.length) {
    analyticsList.appendChild(
      createEmptyState("\u{1F4CA}", t("empty_no_analytics"), t("empty_no_analytics_hint"))
    );
    return;
  }

  for (const [key, value] of entries) {
    const item = document.createElement("div");
    item.className = "panel-item";
    const name = document.createElement("div");
    name.textContent = key;
    const count = document.createElement("div");
    count.className = "panel-item-meta";
    count.textContent = String(value);
    item.appendChild(name);
    item.appendChild(count);
    analyticsList.appendChild(item);
  }

  const historyData = await chrome.storage.local.get({ [ANALYTICS_HISTORY_KEY]: [] });
  const history = Array.isArray(historyData[ANALYTICS_HISTORY_KEY])
    ? historyData[ANALYTICS_HISTORY_KEY]
    : [];
  if (history.length) {
    const latest = history[history.length - 1];
    const meta = document.createElement("div");
    meta.className = "panel-item-meta";
    meta.textContent = t("last_snapshot", latest.date || "");
    analyticsList.appendChild(meta);
  }
}

function shouldIncludeHistory() {
  const box = document.getElementById("export-include-history");
  return !!(box && box.checked);
}

async function exportData() {
  const data = await chrome.storage.local.get(getExportKeys(shouldIncludeHistory()));
  const payload = {
    exportedAt: new Date().toISOString(),
    data
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = t("export_filename");
  link.click();
  URL.revokeObjectURL(url);
}

function showPageStatus(text, kind = "info") {
  const el = document.getElementById("page-status");
  if (!el) return;
  el.hidden = false;
  el.textContent = text;
  el.dataset.kind = kind;
  clearTimeout(showPageStatus._timer);
  showPageStatus._timer = setTimeout(() => { el.hidden = true; }, 6000);
}

function describeRejected(rejected) {
  if (!rejected) return 0;
  return (rejected.keys ? rejected.keys.length : 0) + (rejected.entries || 0);
}

async function importData() {
  const file = importInput.files && importInput.files[0];
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) {
    showPageStatus(t("import_too_large"), "error");
    return;
  }
  const text = await file.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    log("import:invalid-json", error);
    showPageStatus(t("import_invalid_json"), "error");
    return;
  }
  const data = payload && payload.data && typeof payload.data === "object" ? payload.data : payload;
  const { snapshot, rejected } = sanitizeImportSnapshot(data);
  const dropped = describeRejected(rejected);
  if (!Object.keys(snapshot).length) {
    showPageStatus(t("import_nothing_valid", dropped), "error");
    return;
  }
  const res = await sendMessage({ type: "settings:import", snapshot });
  if (!res || !res.ok) {
    showPageStatus(t("import_failed", (res && res.error) || ""), "error");
    return;
  }
  showPageStatus(t("import_done", Object.keys(snapshot).length, dropped), dropped ? "error" : "success");
  settings = await loadSettings();
  normalizeAutoGroupRules();
  applySettingsToUI();
  renderAutoGroupRules();
  renderAnalytics();
  loadSnoozes();
  await loadSessions();
  await renderDuplicates();
}

async function init() {
  settings = await loadSettings();
  if (typeof resolveLocale === "function") {
    const resolved = resolveLocale(settings.language);
    if (resolved !== settings.language) {
      settings.language = resolved;
      saveSettings({ language: resolved });
    }
  }
  await initI18n();
  normalizeLocalizedDefaults();
  migrateLegacyCleanup();
  normalizeAutoGroupRules();
  applySettingsToUI();

  // Appearance: theme picker
  var themeSelect = document.getElementById("theme-select");
  if (themeSelect) {
    themeSelect.value = settings.theme || "system";
    themeSelect.addEventListener("change", function () {
      var theme = themeSelect.value;
      updateSetting("theme", theme);
      if (theme === "light" || theme === "dark") {
        document.documentElement.setAttribute("data-theme", theme);
        localStorage.setItem("tabula-theme", theme);
      } else {
        document.documentElement.removeAttribute("data-theme");
        localStorage.setItem("tabula-theme", "system");
      }
    });
  }

  // Appearance: language picker
  var languageSelect = document.getElementById("language-select");
  if (languageSelect) {
    renderLanguageOptions();
    languageSelect.addEventListener("change", async function () {
      var lang = typeof resolveLocale === "function" ? resolveLocale(languageSelect.value) : languageSelect.value;
      updateSetting("language", lang);
      settings.language = lang;
      await loadLocale(lang);
      if (typeof applyLocaleToDocument === "function") {
        applyLocaleToDocument(lang);
      }
      applyI18n();
      normalizeLocalizedDefaults();
      applySettingsToUI();
      renderLanguageOptions();
    });
  }

  if (achievementDateStyleSelect) {
    achievementDateStyleSelect.addEventListener("change", () => {
      updateSetting("achievementsDateStyle", achievementDateStyleSelect.value);
      settings.achievementsDateStyle = achievementDateStyleSelect.value;
      if (achievementDateFormatSelect) {
        const isRelative = achievementDateStyleSelect.value === "relative";
        achievementDateFormatSelect.disabled = isRelative;
        if (achievementDateClockSelect) achievementDateClockSelect.disabled = isRelative;
      }
      updateAchievementDatePreview();
    });
  }

  if (achievementDateFormatSelect) {
    achievementDateFormatSelect.addEventListener("change", () => {
      updateSetting("achievementsDateFormat", achievementDateFormatSelect.value);
      settings.achievementsDateFormat = achievementDateFormatSelect.value;
      updateAchievementDatePreview();
    });
  }

  if (achievementDateClockSelect) {
    achievementDateClockSelect.addEventListener("change", () => {
      updateSetting("achievementsDateClock", achievementDateClockSelect.value);
      settings.achievementsDateClock = achievementDateClockSelect.value;
      updateAchievementDatePreview();
    });
  }

  await loadSessions();
  await renderDuplicates();
  renderAutoGroupRules();
  renderAnalytics();
  loadSnoozes();
  // Extended init for domain budgets, pinned guardian, workspaces
  budgetDefaultInput.value = String(settings.domainBudgetDefault || 0);
  pinnedGuardianToggle.checked = !!settings.featurePinnedGuardian;
  renderBudgets();
  renderWorkspaces();
  applyAiSettings();
  detectAiCapabilities();
}

saveSessionButton.addEventListener("click", () => saveSession());

sessionNameInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    saveSession();
  }
});

dupIncludePinnedToggle.addEventListener("change", () => {
  updateSetting("duplicatesIncludePinned", dupIncludePinnedToggle.checked);
  renderDuplicates();
});

dupCloseNewestButton.addEventListener("click", () => closeAllDuplicates(true));

dupCloseOldestButton.addEventListener("click", () => closeAllDuplicates(false));

focusExistingToggle.addEventListener("change", () => {
  updateSetting("focusExistingEnabled", focusExistingToggle.checked);
});

focusMatchModeSelect.addEventListener("change", () => {
  updateSetting("focusExistingMatchMode", focusMatchModeSelect.value);
});

focusIncludePinnedToggle.addEventListener("change", () => {
  updateSetting("focusExistingIncludePinned", focusIncludePinnedToggle.checked);
});

dupAutoToggle.addEventListener("change", () => {
  updateSetting("duplicatesAutoCloseEnabled", dupAutoToggle.checked);
});

dupAutoIncludePinnedToggle.addEventListener("change", () => {
  updateSetting("duplicatesAutoCloseIncludePinned", dupAutoIncludePinnedToggle.checked);
});

dupMatchModeSelect.addEventListener("change", () => {
  updateSetting("duplicatesMatchMode", dupMatchModeSelect.value);
  renderDuplicates();
});

snoozeTabButton.addEventListener("click", () => createSnooze("tab"));

snoozeWindowButton.addEventListener("click", () => createSnooze("window"));

snoozeHoursInput.addEventListener("input", () => {
  const value = Math.max(1, Number(snoozeHoursInput.value) || 1);
  snoozeHoursInput.value = String(value);
  updateSetting("snoozeDefaultHours", value);
});

oldTabsEnabledToggle.addEventListener("change", () => {
  updateSetting("oldTabsEnabled", oldTabsEnabledToggle.checked);
});

oldTabsDaysInput.addEventListener("input", () => {
  const value = Math.max(1, Number(oldTabsDaysInput.value) || 1);
  oldTabsDaysInput.value = String(value);
  updateSetting("oldTabsDays", value);
});

oldTabsTitleInput.addEventListener("input", () => {
  updateSetting("oldTabsGroupTitle", oldTabsTitleInput.value);
});

oldTabsColorSelect.addEventListener("change", () => {
  updateSetting("oldTabsGroupColor", oldTabsColorSelect.value);
});

oldTabsCollapseToggle.addEventListener("change", () => {
  updateSetting("oldTabsCollapse", oldTabsCollapseToggle.checked);
});

oldTabsDiscardToggle.addEventListener("change", () => {
  updateSetting("oldTabsDiscard", oldTabsDiscardToggle.checked);
});

oldTabsIncludePinnedToggle.addEventListener("change", () => {
  updateSetting("oldTabsIncludePinned", oldTabsIncludePinnedToggle.checked);
});

oldTabsRunButton.addEventListener("click", () => {
  sendMessage({ type: "oldTabs:run" });
});

closeOldEnabledToggle.addEventListener("change", () => {
  updateSetting("closeOldTabsEnabled", closeOldEnabledToggle.checked);
});

closeOldDaysInput.addEventListener("input", () => {
  const value = Math.max(1, Number(closeOldDaysInput.value) || 1);
  closeOldDaysInput.value = String(value);
  updateSetting("closeOldTabsDays", value);
});

closeOldIncludePinnedToggle.addEventListener("change", () => {
  updateSetting("closeOldTabsIncludePinned", closeOldIncludePinnedToggle.checked);
});

closeOldExcludeInput.addEventListener("input", () => {
  updateSetting("closeOldTabsExcludeDomains", closeOldExcludeInput.value);
});

closeOldRunButton.addEventListener("click", () => {
  sendMessage({
    type: "closeOldTabs:run",
    rule: {
      enabled: closeOldEnabledToggle.checked,
      days: Number(closeOldDaysInput.value) || 1,
      includePinned: closeOldIncludePinnedToggle.checked,
      excludeDomains: closeOldExcludeInput.value
    }
  });
});

if (readLaterCloseTabToggle) readLaterCloseTabToggle.addEventListener("change", () => {
  updateSetting("readLaterCloseTab", readLaterCloseTabToggle.checked);
});

if (autoSortDomainToggle) autoSortDomainToggle.addEventListener("change", () => {
  updateSetting("autoSortByDomainEnabled", autoSortDomainToggle.checked);
});

autoGroupEnabledToggle.addEventListener("change", () => {
  updateSetting("autoGroupEnabled", autoGroupEnabledToggle.checked);
});

autoGroupAddButton.addEventListener("click", () => addRule());

autoGroupApplyButton.addEventListener("click", () => sendMessage({ type: "autoGroup:applyAll" }));

analyticsEnabledToggle.addEventListener("change", () => {
  updateSetting("analyticsEnabled", analyticsEnabledToggle.checked);
});

analyticsResetButton.addEventListener("click", async () => {
  await sendMessage({ type: "analytics:clear" });
  renderAnalytics();
});

exportButton.addEventListener("click", () => exportData());

importButton.addEventListener("click", () => importData());

/* ── Domain Budgets ── */

const budgetDefaultInput = document.getElementById("budget-default");
const budgetDomainInput = document.getElementById("budget-domain");
const budgetLimitInput = document.getElementById("budget-limit");
const budgetAddButton = document.getElementById("budget-add");
const budgetList = document.getElementById("budget-list");

function renderBudgets() {
  clearElement(budgetList);
  const budgets = settings.domainBudgets || {};
  const entries = Object.entries(budgets);
  if (!entries.length) {
    budgetList.appendChild(
      createEmptyState("\u{1F4B0}", t("empty_no_budgets"), t("empty_no_budgets_hint"))
    );
    return;
  }
  for (const [domain, limit] of entries.sort()) {
    const item = document.createElement("div");
    item.className = "panel-item";
    const name = document.createElement("div");
    name.textContent = t("budget_info", domain, limit);
    const btn = document.createElement("button");
    btn.textContent = t("btn_remove");
    btn.className = "btn-danger";
    btn.setAttribute("data-tooltip", t("tooltip_remove_budget"));
    btn.addEventListener("click", () => {
      delete settings.domainBudgets[domain];
      saveSettings({ domainBudgets: settings.domainBudgets });
      sendMessage({ type: "domainBudget:set", domain, limit: 0 });
      renderBudgets();
    });
    item.appendChild(name);
    item.appendChild(btn);
    budgetList.appendChild(item);
  }
}

budgetDefaultInput.addEventListener("input", () => {
  const val = Math.max(0, Number(budgetDefaultInput.value) || 0);
  updateSetting("domainBudgetDefault", val);
});

budgetAddButton.addEventListener("click", () => {
  const domain = budgetDomainInput.value.trim().toLowerCase();
  const limit = Math.max(1, Number(budgetLimitInput.value) || 5);
  if (!domain) return;
  if (!settings.domainBudgets) settings.domainBudgets = {};
  settings.domainBudgets[domain] = limit;
  saveSettings({ domainBudgets: settings.domainBudgets });
  sendMessage({ type: "domainBudget:set", domain, limit });
  budgetDomainInput.value = "";
  renderBudgets();
});

/* ── Pinned Guardian ── */

const pinnedGuardianToggle = document.getElementById("pinned-guardian-enabled");
pinnedGuardianToggle.addEventListener("change", () => {
  updateSetting("featurePinnedGuardian", pinnedGuardianToggle.checked);
});

/* ── Workspaces ── */

const workspaceNameInput = document.getElementById("workspace-name");
const workspaceSaveButton = document.getElementById("workspace-save");
const workspaceListEl = document.getElementById("workspace-list");

async function renderWorkspaces() {
  const res = await sendMessage({ type: "workspace:list" });
  clearElement(workspaceListEl);
  const workspaces = res?.workspaces || [];
  if (!workspaces.length) {
    workspaceListEl.appendChild(
      createEmptyState("\u{1F5C2}", t("empty_no_workspaces"), t("empty_no_workspaces_hint"))
    );
    return;
  }
  for (const ws of workspaces) {
    const item = document.createElement("div");
    item.className = "panel-item";
    const name = document.createElement("div");
    name.textContent = t("workspace_info", ws.name, ws.tabs.length, formatDateTime(ws.savedAt));
    const actions = document.createElement("div");
    const restoreBtn = document.createElement("button");
    restoreBtn.textContent = t("btn_restore");
    restoreBtn.setAttribute("data-tooltip", t("tooltip_restore_workspace"));
    restoreBtn.addEventListener("click", () => sendMessage({ type: "workspace:restore", id: ws.id }));
    const deleteBtn = document.createElement("button");
    deleteBtn.textContent = t("btn_delete");
    deleteBtn.className = "btn-danger";
    deleteBtn.setAttribute("data-tooltip", t("tooltip_delete_workspace"));
    deleteBtn.addEventListener("click", async () => {
      await sendMessage({ type: "workspace:delete", id: ws.id });
      renderWorkspaces();
    });
    actions.appendChild(restoreBtn);
    actions.appendChild(deleteBtn);
    item.appendChild(name);
    item.appendChild(actions);
    workspaceListEl.appendChild(item);
  }
}

/* ── AI & Experiments toggles ── */

const aiEnabledToggle = document.getElementById("ai-enabled");
const aiSubToggles = document.getElementById("ai-sub-toggles");
const aiNamingToggle = document.getElementById("ai-naming");
const aiSearchToggle = document.getElementById("ai-search");
const aiSessionSummaryToggle = document.getElementById("ai-session-summary");
const aiTabSummariesToggle = document.getElementById("ai-tab-summaries");
const aiLanguageDetectionToggle = document.getElementById("ai-language-detection");
const aiClusteringToggle = document.getElementById("ai-clustering");
const smartHibernateToggle = document.getElementById("smart-hibernate-enabled");
const hibernateThresholdMediumInput = document.getElementById("hibernate-threshold-medium");
const hibernateThresholdHighInput = document.getElementById("hibernate-threshold-high");
const hibernateThresholdCriticalInput = document.getElementById("hibernate-threshold-critical");
const hibernateMinAgeInput = document.getElementById("hibernate-min-age");
const hibernateAgeWeightInput = document.getElementById("hibernate-age-weight");
const hibernatePerWindowStratifyToggle = document.getElementById("hibernate-per-window-stratify");
const hibernateAdaptivePercentInput = document.getElementById("hibernate-adaptive-percent");
const hibernateDomainWeightsInput = document.getElementById("hibernate-domain-weights");
const hibernateNotifyOnCycleToggle = document.getElementById("hibernate-notify-on-cycle");
const settingsExportButton = document.getElementById("settings-export");
const settingsImportButton = document.getElementById("settings-import");
const settingsBackupStatus = document.getElementById("settings-backup-status");

/**
 * Parses the per-domain weights textarea. Two formats accepted per line:
 *   - `domain.com offset`              → score offset only
 *   - `domain.com offset ttl-hours`    → score offset + auto-close TTL
 *
 * Stored shape stays minimal: `number` when only an offset is set,
 * `{ offset, ttlHours }` when both are. The background script branches on
 * `typeof` so unaffected (offset-only) entries keep their tiny form.
 *
 * Trailing `h` on the TTL is permitted (`24h` and `24` both work) so the
 * textarea round-trips human-friendly even after normalisation.
 */
function parseDomainWeights(text) {
  const out = {};
  if (typeof text !== "string") return out;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const tokens = line.split(/\s+/);
    if (tokens.length < 2) continue;
    const last = tokens[tokens.length - 1];
    const ttlMatch = last.match(/^(-?\d+(?:\.\d+)?)h?$/i);
    const secondLast = tokens.length >= 3 ? tokens[tokens.length - 2] : null;
    const offsetMatch = secondLast ? secondLast.match(/^-?\d+(?:\.\d+)?$/) : null;
    let offset, ttlHours, domainTokens;
    if (offsetMatch && ttlMatch) {
      offset = Number(secondLast);
      ttlHours = Number(ttlMatch[1]);
      domainTokens = tokens.slice(0, -2);
    } else {
      const justOffset = Number(last);
      if (!Number.isFinite(justOffset)) continue;
      offset = justOffset;
      ttlHours = null;
      domainTokens = tokens.slice(0, -1);
    }
    const domain = domainTokens.join(" ").toLowerCase();
    if (!domain) continue;
    out[domain] = (ttlHours != null && Number.isFinite(ttlHours) && ttlHours > 0)
      ? { offset, ttlHours }
      : offset;
  }
  return out;
}

/** Renders the stored object back to textarea lines, preserving optional TTL. */
function stringifyDomainWeights(weights) {
  if (!weights || typeof weights !== "object") return "";
  return Object.entries(weights).map(([host, value]) => {
    if (value && typeof value === "object" && Number.isFinite(value.offset)) {
      const ttl = Number.isFinite(value.ttlHours) && value.ttlHours > 0 ? ` ${value.ttlHours}h` : "";
      return `${host} ${value.offset}${ttl}`;
    }
    return `${host} ${value}`;
  }).join("\n");
}
const predictivePreloadToggle = document.getElementById("predictive-preload-enabled");
const preloadMinConfidenceInput = document.getElementById("preload-min-confidence");
const preloadMaxUrlsInput = document.getElementById("preload-max-urls");
const splitViewToggle = document.getElementById("split-view-enabled");

function syncAiSubToggles() {
  const on = aiEnabledToggle && aiEnabledToggle.checked;
  if (aiSubToggles) {
    aiSubToggles.style.opacity = on ? "" : "0.5";
    aiSubToggles.style.pointerEvents = on ? "" : "none";
  }
  [aiNamingToggle, aiSearchToggle, aiSessionSummaryToggle, aiTabSummariesToggle, aiClusteringToggle].forEach(el => {
    if (el) el.disabled = !on;
  });
}

function applyAiSettings() {
  if (aiEnabledToggle) aiEnabledToggle.checked = settings.aiEnabled;
  if (aiNamingToggle) aiNamingToggle.checked = settings.featureAiNaming;
  if (aiSearchToggle) aiSearchToggle.checked = settings.featureAiSearch;
  if (aiSessionSummaryToggle) aiSessionSummaryToggle.checked = settings.featureAiSessionSummary;
  if (aiTabSummariesToggle) aiTabSummariesToggle.checked = settings.featureTabSummaries;
  if (aiLanguageDetectionToggle) aiLanguageDetectionToggle.checked = settings.featureLanguageDetection;
  if (aiClusteringToggle) aiClusteringToggle.checked = settings.featureAiClustering;
  if (smartHibernateToggle) smartHibernateToggle.checked = settings.featureSmartHibernate;
  if (hibernateThresholdMediumInput) hibernateThresholdMediumInput.value = String(settings.hibernateMemoryThresholdMedium);
  if (hibernateThresholdHighInput) hibernateThresholdHighInput.value = String(settings.hibernateMemoryThresholdHigh);
  if (hibernateThresholdCriticalInput) hibernateThresholdCriticalInput.value = String(settings.hibernateMemoryThresholdCritical);
  if (hibernateMinAgeInput) hibernateMinAgeInput.value = String(settings.hibernateMinAgeMinutes);
  if (hibernateAgeWeightInput) hibernateAgeWeightInput.value = String(settings.hibernateAgeWeight);
  if (hibernatePerWindowStratifyToggle) hibernatePerWindowStratifyToggle.checked = settings.hibernatePerWindowStratify !== false;
  if (hibernateAdaptivePercentInput) hibernateAdaptivePercentInput.value = String(settings.hibernateAdaptivePercent ?? 10);
  if (hibernateDomainWeightsInput) hibernateDomainWeightsInput.value = stringifyDomainWeights(settings.hibernateDomainWeights);
  if (hibernateNotifyOnCycleToggle) hibernateNotifyOnCycleToggle.checked = !!settings.hibernateNotifyOnCycle;
  if (predictivePreloadToggle) predictivePreloadToggle.checked = settings.featurePredictivePreload;
  const syncToggleEl = document.getElementById("settings-sync-enabled");
  if (syncToggleEl) syncToggleEl.checked = settings.featureSettingsSync === true;
  if (preloadMinConfidenceInput) preloadMinConfidenceInput.value = String(settings.preloadMinConfidence);
  if (preloadMaxUrlsInput) preloadMaxUrlsInput.value = String(settings.preloadMaxUrls);
  if (splitViewToggle) splitViewToggle.checked = settings.featureSplitView;
  syncAiSubToggles();
}

function detectAiCapabilities() {
  const statusEl = document.getElementById("ai-status");
  if (!statusEl) return;
  while (statusEl.firstChild) statusEl.removeChild(statusEl.firstChild);

  const checks = [
    { label: "Prompt API (Gemini Nano)", test: () => typeof self.ai !== "undefined" && !!self.ai.languageModel, blocks: [aiEnabledToggle] },
    { label: "Summarizer API", test: () => typeof self.ai !== "undefined" && !!self.ai.summarizer, blocks: [aiTabSummariesToggle] },
  ];

  for (const check of checks) {
    const available = check.test();
    const msg = document.createElement("div");
    msg.className = available ? "ai-status-msg available" : "ai-status-msg unavailable";
    if (available) {
      msg.textContent = "\u2713 " + check.label;
    } else {
      msg.textContent = "\u2717 " + check.label + " \u2014 " + t("ai_status_hint");
      for (const toggle of check.blocks) {
        if (toggle) { toggle.disabled = true; toggle.checked = false; }
      }
    }
    statusEl.appendChild(msg);
  }

  // If master is blocked, grey out all sub-toggles
  if (aiEnabledToggle && aiEnabledToggle.disabled) syncAiSubToggles();
}

if (aiEnabledToggle) aiEnabledToggle.addEventListener("change", () => { updateSetting("aiEnabled", aiEnabledToggle.checked); syncAiSubToggles(); });
if (aiNamingToggle) aiNamingToggle.addEventListener("change", () => updateSetting("featureAiNaming", aiNamingToggle.checked));
if (aiSearchToggle) aiSearchToggle.addEventListener("change", () => updateSetting("featureAiSearch", aiSearchToggle.checked));
if (aiSessionSummaryToggle) aiSessionSummaryToggle.addEventListener("change", () => updateSetting("featureAiSessionSummary", aiSessionSummaryToggle.checked));
if (aiLanguageDetectionToggle) aiLanguageDetectionToggle.addEventListener("change", () => updateSetting("featureLanguageDetection", aiLanguageDetectionToggle.checked));
if (aiClusteringToggle) aiClusteringToggle.addEventListener("change", () => updateSetting("featureAiClustering", aiClusteringToggle.checked));
if (smartHibernateToggle) smartHibernateToggle.addEventListener("change", () => updateSetting("featureSmartHibernate", smartHibernateToggle.checked));
if (hibernateThresholdMediumInput) hibernateThresholdMediumInput.addEventListener("change", () => updateSetting("hibernateMemoryThresholdMedium", Number(hibernateThresholdMediumInput.value) || 60));
if (hibernateThresholdHighInput) hibernateThresholdHighInput.addEventListener("change", () => updateSetting("hibernateMemoryThresholdHigh", Number(hibernateThresholdHighInput.value) || 75));
if (hibernateThresholdCriticalInput) hibernateThresholdCriticalInput.addEventListener("change", () => updateSetting("hibernateMemoryThresholdCritical", Number(hibernateThresholdCriticalInput.value) || 90));
if (hibernateMinAgeInput) hibernateMinAgeInput.addEventListener("change", () => updateSetting("hibernateMinAgeMinutes", Number(hibernateMinAgeInput.value) || 30));
if (hibernateAgeWeightInput) hibernateAgeWeightInput.addEventListener("change", () => updateSetting("hibernateAgeWeight", Number(hibernateAgeWeightInput.value) || 15));
if (hibernatePerWindowStratifyToggle) hibernatePerWindowStratifyToggle.addEventListener("change", () => updateSetting("hibernatePerWindowStratify", hibernatePerWindowStratifyToggle.checked));
if (hibernateAdaptivePercentInput) hibernateAdaptivePercentInput.addEventListener("change", () => updateSetting("hibernateAdaptivePercent", Math.max(0, Math.min(50, Number(hibernateAdaptivePercentInput.value) || 10))));
if (hibernateDomainWeightsInput) hibernateDomainWeightsInput.addEventListener("change", () => {
  // Save as parsed object; re-stringify so the textarea normalises (e.g.,
  // strips comments and blank lines) on the user's next visit.
  const parsed = parseDomainWeights(hibernateDomainWeightsInput.value);
  updateSetting("hibernateDomainWeights", parsed);
  hibernateDomainWeightsInput.value = stringifyDomainWeights(parsed);
});
if (hibernateNotifyOnCycleToggle) hibernateNotifyOnCycleToggle.addEventListener("change", () => updateSetting("hibernateNotifyOnCycle", hibernateNotifyOnCycleToggle.checked));

/**
 * Settings backup/restore. Export copies settings + user-curated data to the
 * clipboard as JSON (history/activity log only when the checkbox is on).
 * Import reads the clipboard on click, validates it with
 * `sanitizeImportSnapshot`, then round-trips through the background's
 * `settings:import` handler so the service worker re-reads its cache.
 */
function showBackupStatus(text, kind = "info") {
  if (!settingsBackupStatus) return;
  settingsBackupStatus.hidden = false;
  settingsBackupStatus.textContent = text;
  settingsBackupStatus.dataset.kind = kind;
  clearTimeout(showBackupStatus._timer);
  showBackupStatus._timer = setTimeout(() => { settingsBackupStatus.hidden = true; }, 6000);
}

if (settingsExportButton) {
  settingsExportButton.addEventListener("click", async () => {
    try {
      const snapshot = await chrome.storage.local.get(getExportKeys(shouldIncludeHistory()));
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      showBackupStatus(t("backup_copied", Object.keys(snapshot).length), "success");
    } catch (err) {
      showBackupStatus(t("backup_clipboard_write_failed", (err && err.message) || ""), "error");
    }
  });
}

if (settingsImportButton) {
  settingsImportButton.addEventListener("click", async () => {
    let input = "";
    try {
      input = await navigator.clipboard.readText();
    } catch (err) {
      showBackupStatus(t("backup_clipboard_read_failed"), "error");
      return;
    }
    if (!input || !input.trim()) {
      showBackupStatus(t("backup_clipboard_empty"), "error");
      return;
    }
    if (input.length > MAX_IMPORT_BYTES) {
      showBackupStatus(t("import_too_large"), "error");
      return;
    }
    let parsed;
    try { parsed = JSON.parse(input); }
    catch (err) {
      showBackupStatus(t("import_invalid_json"), "error");
      return;
    }
    const raw = parsed && parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : parsed;
    const { snapshot, rejected } = sanitizeImportSnapshot(raw);
    const dropped = describeRejected(rejected);
    if (!Object.keys(snapshot).length) {
      showBackupStatus(t("import_nothing_valid", dropped), "error");
      return;
    }
    const res = await sendMessage({ type: "settings:import", snapshot });
    if (res && res.ok) {
      showBackupStatus(t("import_done", Object.keys(snapshot).length, dropped), dropped ? "error" : "success");
      settings = await loadSettings();
      applySettingsToUI();
    } else {
      showBackupStatus(t("import_failed", (res && res.error) || ""), "error");
    }
  });
}

/**
 * Enabling a feature that needs host access must request the permission from
 * the click handler (user gesture). If denied, revert the toggle.
 */
function bindPermissionToggle(toggle, key) {
  if (!toggle) return;
  toggle.addEventListener("change", () => {
    if (!toggle.checked) { updateSetting(key, false); return; }
    let request;
    try {
      request = chrome.permissions.request({ origins: ["<all_urls>"] });
    } catch (err) {
      request = Promise.resolve(false);
    }
    Promise.resolve(request).then((granted) => {
      if (granted) {
        updateSetting(key, true);
      } else {
        toggle.checked = false;
        updateSetting(key, false);
        showPageStatus(t("permission_denied"), "error");
      }
    }, () => {
      toggle.checked = false;
      updateSetting(key, false);
      showPageStatus(t("permission_denied"), "error");
    });
  });
}
bindPermissionToggle(aiTabSummariesToggle, "featureTabSummaries");
bindPermissionToggle(predictivePreloadToggle, "featurePredictivePreload");

const settingsSyncToggle = document.getElementById("settings-sync-enabled");
if (settingsSyncToggle) settingsSyncToggle.addEventListener("change", () => updateSetting("featureSettingsSync", settingsSyncToggle.checked));

if (preloadMinConfidenceInput) preloadMinConfidenceInput.addEventListener("change", () => updateSetting("preloadMinConfidence", Number(preloadMinConfidenceInput.value) || 5));
if (preloadMaxUrlsInput) preloadMaxUrlsInput.addEventListener("change", () => updateSetting("preloadMaxUrls", Number(preloadMaxUrlsInput.value) || 3));
if (splitViewToggle) splitViewToggle.addEventListener("change", () => updateSetting("featureSplitView", splitViewToggle.checked));

workspaceSaveButton.addEventListener("click", async () => {
  const name = workspaceNameInput.value.trim() || t("workspace_default_name", formatDateTime(Date.now()));
  await sendMessage({ type: "workspace:save", name });
  workspaceNameInput.value = "";
  renderWorkspaces();
});

init();
