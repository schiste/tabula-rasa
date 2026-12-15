const ACHIEVEMENTS_STORAGE_KEY = "tabulaAchievements";
const READING_QUEUE_KEY = "tabulaReadingQueue";
const SNOOZE_KEY = "tabulaSnoozes";
const ANALYTICS_KEY = "tabulaAnalytics";
const CLOSED_HISTORY_KEY = "tabulaClosedHistory";
const SESSIONS_KEY = "tabOrganizerSessions";

const summaryEl = document.getElementById("achievements-summary");
const listEl = document.getElementById("achievements-list");
const refreshBtn = document.getElementById("achievements-refresh");
const statusEl = document.getElementById("achievements-status");
const achievementToast = document.getElementById("achievement-toast");
const achievementText = document.getElementById("achievement-text");
const achievementViewBtn = document.getElementById("achievement-view");
const achievementDismissBtn = document.getElementById("achievement-dismiss");

let refreshTimer = null;
let refreshInFlight = false;
let achievementToastTimer = null;
let settings = { ...SETTINGS_DEFAULTS };

function formatNumber(value) {
  return new Intl.NumberFormat().format(value || 0);
}

function formatTemplate(template, args) {
  let text = String(template || "");
  args.forEach((value, index) => {
    text = text.split(`$${index + 1}`).join(String(value));
  });
  return text;
}

function formatRelativeTime(timestamp) {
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

function formatAbsoluteTime(timestamp) {
  const dt = new Date(timestamp);
  if (Number.isNaN(dt.getTime())) return t("unknown");
  const format = settings.achievementsDateFormat || "locale";
  const clock = settings.achievementsDateClock || "24h";
  if (format === "locale") {
    return dt.toLocaleString(settings.language || undefined, { hour12: clock === "12h" });
  }
  const pad = (value) => String(value).padStart(2, "0");
  const year = dt.getFullYear();
  const month = pad(dt.getMonth() + 1);
  const day = pad(dt.getDate());
  const minute = pad(dt.getMinutes());
  let hour = dt.getHours();
  let time = "";

  if (clock === "12h") {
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

function formatUnlockedAt(timestamp) {
  if (!timestamp) return "";
  const style = settings.achievementsDateStyle || "relative";
  return style === "relative" ? formatRelativeTime(timestamp) : formatAbsoluteTime(timestamp);
}

function getAchievementName(achievement) {
  const localized = t(achievement.nameKey || "");
  if (localized && localized !== (achievement.nameKey || "")) return localized;
  return achievement.name || achievement.id;
}

function getAchievementDescription(achievement, targetValue) {
  const localized = t(achievement.descriptionKey || "", targetValue);
  if (localized && localized !== (achievement.descriptionKey || "")) return localized;
  return formatTemplate(achievement.description || "", [targetValue]);
}

function showStatus(message, tone = "info") {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.hidden = false;
  statusEl.classList.toggle("status-message--error", tone === "error");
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

function renderSummary(stats, state) {
  if (!summaryEl) return;
  clearElement(summaryEl);

  const unlockedCount = ACHIEVEMENTS.filter((a) => state.unlocked && state.unlocked[a.id]).length;
  const totalCount = ACHIEVEMENTS.length;

  const cards = [
    {
      value: `${formatNumber(unlockedCount)} / ${formatNumber(totalCount)}`,
      label: t("achievements_summary_unlocked", formatNumber(unlockedCount), formatNumber(totalCount))
    },
    {
      value: formatNumber(stats.totalTabs),
      label: t("achievements_summary_tabs")
    },
    {
      value: formatNumber(stats.uniqueDomains),
      label: t("achievements_summary_domains")
    },
    {
      value: formatNumber(stats.groupedTabs),
      label: t("achievements_summary_grouped")
    },
    {
      value: formatNumber(stats.pinnedTabs),
      label: t("achievements_summary_pinned")
    }
  ];

  for (const card of cards) {
    const wrapper = document.createElement("div");
    wrapper.className = "achievement-summary-card";

    const value = document.createElement("div");
    value.className = "achievement-summary-value";
    value.textContent = card.value;

    const label = document.createElement("div");
    label.className = "achievement-summary-label";
    label.textContent = card.label;

    wrapper.appendChild(value);
    wrapper.appendChild(label);
    summaryEl.appendChild(wrapper);
  }
}

function renderAchievements(stats, state) {
  if (!listEl) return;
  clearElement(listEl);

  const unlockedItems = ACHIEVEMENTS.filter((achievement) => state.unlocked && state.unlocked[achievement.id]);
  if (!unlockedItems.length) {
    const empty = document.createElement("div");
    empty.className = "panel-item";
    empty.textContent = t("achievements_empty");
    listEl.appendChild(empty);
    return;
  }

  for (const achievement of unlockedItems) {
    let target = achievement.target || 1;
    let current = achievement.getCurrent ? achievement.getCurrent(stats) : 0;
    if (typeof achievement.getProgress === "function") {
      const progress = achievement.getProgress(stats, state);
      if (progress) {
        if (typeof progress.target === "number") target = progress.target;
        if (typeof progress.current === "number") current = progress.current;
      }
    }
    const unlockedEntry = state.unlocked ? state.unlocked[achievement.id] : null;
    const reason = unlockedEntry && unlockedEntry.reason ? unlockedEntry.reason : "";
    const unlockedAt = unlockedEntry && unlockedEntry.unlockedAt ? unlockedEntry.unlockedAt : null;
    const lockedValue = unlockedEntry && typeof unlockedEntry.value === "number" ? unlockedEntry.value : current;
    const displayCurrent = Math.max(current || 0, lockedValue || 0);
    const percent = target > 0 ? Math.min(displayCurrent / target, 1) : 1;

    const card = document.createElement("div");
    card.className = "achievement-card unlocked";
    card.dataset.ui = "achievement-card";
    card.dataset.achievementId = achievement.id;

    const header = document.createElement("div");
    header.className = "achievement-header";

    const name = document.createElement("div");
    name.className = "achievement-name";
    name.textContent = getAchievementName(achievement);

    const status = document.createElement("div");
    status.className = "achievement-status";
    status.textContent = t("achievements_unlocked");

    header.appendChild(name);
    header.appendChild(status);

    const desc = document.createElement("div");
    desc.className = "achievement-description";
    desc.textContent = getAchievementDescription(achievement, formatNumber(target));

    const progress = document.createElement("div");
    progress.className = "achievement-progress";
    const bar = document.createElement("div");
    bar.className = "achievement-progress-bar";
    bar.style.width = `${percent * 100}%`;
    progress.appendChild(bar);

    const meta = document.createElement("div");
    meta.className = "achievement-progress-meta";
    meta.textContent = t("achievements_progress", formatNumber(Math.min(displayCurrent, target)), formatNumber(target));

    card.appendChild(header);
    card.appendChild(desc);
    card.appendChild(progress);
    card.appendChild(meta);

    if (unlockedAt) {
      const dateEl = document.createElement("div");
      dateEl.className = "achievement-unlocked-date";
      dateEl.textContent = t("achievements_unlocked_at", formatUnlockedAt(unlockedAt));
      card.appendChild(dateEl);
    }

    if (reason) {
      const reasonEl = document.createElement("div");
      reasonEl.className = "achievement-reason";
      reasonEl.textContent = t("achievements_reason", reason);
      card.appendChild(reasonEl);
    }

    listEl.appendChild(card);
  }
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

async function refreshAchievements({ silent = false } = {}) {
  if (refreshInFlight) return;
  refreshInFlight = true;
  if (!silent) showStatus(t("achievements_refreshing"));
  try {
    const tabs = await tabsQuery({});
    const context = await getAchievementContext();
    const stats = computeAchievementStats(tabs, context);
    const stored = await getLocal(ACHIEVEMENTS_STORAGE_KEY, { unlocked: {}, updatedAt: 0 });
    const nextState = updateAchievementState(stats, stored);
    await setLocal(ACHIEVEMENTS_STORAGE_KEY, nextState);
    renderSummary(stats, nextState);
    renderAchievements(stats, nextState);
    showStatus(t("achievements_last_updated", formatDateTime(nextState.updatedAt)));
  } catch (err) {
    log("achievements:refresh-error", err);
    showStatus(t("achievements_refresh_failed"), "error");
  } finally {
    refreshInFlight = false;
  }
}

function scheduleRefresh() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    refreshAchievements({ silent: true });
  }, 300);
}

async function init() {
  settings = await loadSettings();
  await initI18n();
  chrome.runtime.sendMessage({ type: "achievements:clearPending" }).catch(() => {});
  await refreshAchievements({ silent: true });
}

if (refreshBtn) refreshBtn.addEventListener("click", () => refreshAchievements());
if (achievementViewBtn) {
  achievementViewBtn.addEventListener("click", () => {
    hideAchievementToast();
  });
}
if (achievementDismissBtn) achievementDismissBtn.addEventListener("click", hideAchievementToast);

chrome.tabs.onCreated.addListener(scheduleRefresh);
chrome.tabs.onRemoved.addListener(scheduleRefresh);
chrome.tabs.onUpdated.addListener(scheduleRefresh);
chrome.tabs.onActivated.addListener(scheduleRefresh);
if (chrome.tabGroups && chrome.tabGroups.onUpdated) chrome.tabGroups.onUpdated.addListener(scheduleRefresh);

chrome.runtime.onMessage.addListener((message) => {
  if (!message) return;
  if (message.type === "achievement:unlocked") {
    showAchievementToast(message.achievements);
    refreshAchievements({ silent: true });
  }
});

if (chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes) => {
    let updated = false;
    if (changes.achievementsDateStyle) {
      settings.achievementsDateStyle = changes.achievementsDateStyle.newValue;
      updated = true;
    }
    if (changes.achievementsDateFormat) {
      settings.achievementsDateFormat = changes.achievementsDateFormat.newValue;
      updated = true;
    }
    if (changes.achievementsDateClock) {
      settings.achievementsDateClock = changes.achievementsDateClock.newValue;
      updated = true;
    }
    if (changes.language) {
      settings.language = changes.language.newValue;
      updated = true;
    }
    if (updated) refreshAchievements({ silent: true });
  });
}

init();
