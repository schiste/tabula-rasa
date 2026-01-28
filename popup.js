let settings = { ...SETTINGS_DEFAULTS };

const feedbackEl = document.getElementById("action-feedback");
let feedbackTimer = null;

function showFeedback(text) {
  feedbackEl.textContent = text;
  feedbackEl.hidden = false;
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => { feedbackEl.hidden = true; }, 2500);
}

/* ── Tab count ── */
async function updateTabCount() {
  const tabs = await tabsQuery({});
  const el = document.getElementById("tab-count");
  if (el) el.textContent = tabs.length === 1 ? t("tab_count", tabs.length) : t("tabs_count", tabs.length);
}

/* ── Actions ── */

// Close duplicates (keep newest)
document.getElementById("action-close-duplicates").addEventListener("click", async () => {
  const tabs = await tabsQuery({});
  const seen = new Map();
  const toClose = [];
  // Sort newest first so we keep newest
  const sorted = tabs.slice().sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  for (const tab of sorted) {
    const url = tab.url || tab.pendingUrl || "";
    if (!url || url.startsWith("chrome://")) continue;
    if (seen.has(url)) {
      toClose.push(tab.id);
    } else {
      seen.set(url, tab.id);
    }
  }
  if (toClose.length) {
    chrome.tabs.remove(toClose);
    showFeedback(t("closed_dup_tabs_plural", toClose.length));
  } else {
    showFeedback(t("empty_no_duplicates"));
  }
});

// Snooze current tab
document.getElementById("action-snooze").addEventListener("click", async () => {
  const [activeTab] = await tabsQuery({ active: true, currentWindow: true });
  if (!activeTab) return;
  const hours = settings.snoozeDefaultHours || 24;
  await chrome.runtime.sendMessage({
    type: "snooze:create",
    tabIds: [activeTab.id],
    windowId: activeTab.windowId,
    durationMs: hours * 3600000
  });
  showFeedback(t("popup_feedback_snoozed", hours));
});

// Discard inactive
document.getElementById("action-discard").addEventListener("click", async () => {
  const tabs = await tabsQuery({});
  const ids = tabs.filter((t) => !t.active && !t.discarded).map((t) => t.id);
  if (ids.length) {
    await chrome.runtime.sendMessage({ type: "discard:run", tabIds: ids });
    showFeedback(t("popup_feedback_discarded", ids.length));
  } else {
    showFeedback(t("popup_feedback_nothing"));
  }
});

// Save session
document.getElementById("action-save-session").addEventListener("click", async () => {
  const tabs = await tabsQuery({});
  const name = t("session_default_name", new Date().toLocaleDateString());
  const session = {
    name,
    tabs: tabs.map((t) => ({ url: t.url || t.pendingUrl, title: t.title })),
    createdAt: Date.now()
  };
  const SESSIONS_KEY = "sessions_v1";
  const existing = await getLocal(SESSIONS_KEY, []);
  existing.unshift(session);
  await setLocal(SESSIONS_KEY, existing.slice(0, 50));
  showFeedback(t("popup_feedback_session_saved"));
});

// Sort tabs by domain
document.getElementById("action-sort-domain").addEventListener("click", async () => {
  const tabs = await tabsQuery({ currentWindow: true });
  const ungrouped = tabs.filter((t) => t.groupId === -1 && !t.pinned);
  if (ungrouped.length < 2) {
    showFeedback(t("popup_feedback_nothing"));
    return;
  }
  const sorted = ungrouped.slice().sort((a, b) => {
    const da = hostOf(a);
    const db = hostOf(b);
    if (da !== db) return da.localeCompare(db);
    return a.index - b.index;
  });
  const startIndex = ungrouped.reduce((min, t) => Math.min(min, t.index), Infinity);
  for (let i = 0; i < sorted.length; i++) {
    await new Promise((r) => chrome.tabs.move(sorted[i].id, { index: startIndex + i }, r));
  }
  showFeedback(t("popup_feedback_sorted"));
});

function hostOf(tab) {
  try {
    return new URL(tab.url || tab.pendingUrl || "").hostname.toLowerCase();
  } catch {
    return "";
  }
}

// Group old tabs
document.getElementById("action-group-old").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "oldTabs:run" });
  showFeedback(t("popup_feedback_grouped_old"));
});

// Open dashboard
document.getElementById("open-dashboard").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
});

/* ── Reading Queue ── */
const readingListEl = document.getElementById("reading-list");
const readingEmptyEl = document.getElementById("reading-empty");

async function renderReadingQueue() {
  const res = await chrome.runtime.sendMessage({ type: "readingQueue:list" });
  const queue = (res && res.queue) || [];
  readingListEl.textContent = "";
  readingEmptyEl.hidden = queue.length > 0;
  for (const item of queue.slice(0, 8)) {
    const li = document.createElement("li");
    li.className = "reading-item";
    const a = document.createElement("a");
    a.className = "reading-item-link";
    a.href = item.url;
    a.textContent = item.title || item.url;
    a.addEventListener("click", (e) => {
      e.preventDefault();
      chrome.tabs.create({ url: item.url });
    });
    const rm = document.createElement("button");
    rm.className = "reading-item-remove";
    rm.textContent = "\u00d7";
    rm.setAttribute("aria-label", t("aria_remove_queue_item", item.title || item.url || t("untitled")));
    rm.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "readingQueue:remove", id: item.id });
      renderReadingQueue();
    });
    li.append(a, rm);
    readingListEl.appendChild(li);
  }
}

// Add current tab to reading queue
document.getElementById("action-read-later").addEventListener("click", async () => {
  const [activeTab] = await tabsQuery({ active: true, currentWindow: true });
  if (!activeTab) return;
  await chrome.runtime.sendMessage({
    type: "readingQueue:add",
    url: activeTab.url || activeTab.pendingUrl,
    title: activeTab.title
  });
  if (settings.readLaterCloseTab) {
    chrome.tabs.remove(activeTab.id);
  }
  renderReadingQueue();
});

async function init() {
  settings = await loadSettings();
  await initI18n();
  updateTabCount();
  renderReadingQueue();
}

init();
