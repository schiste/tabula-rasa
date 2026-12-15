let settings = { ...SETTINGS_DEFAULTS };

const feedbackEl = document.getElementById("action-feedback");
let feedbackTimer = null;

function showFeedback(text) {
  feedbackEl.textContent = text;
  feedbackEl.hidden = false;
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => { feedbackEl.hidden = true; }, 2500);
}

/** sendMessage that never rejects: reads lastError, shows a failure notice. */
async function sendMessageSafe(message) {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch (err) {
    void chrome.runtime.lastError;
    console.warn("[popup] message failed", message && message.type, err);
    showFeedback(t("popup_feedback_failed"));
    return undefined;
  }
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
    chrome.tabs.remove(toClose, () => { void chrome.runtime.lastError; });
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
  await sendMessageSafe({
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
    await sendMessageSafe({ type: "discard:run", tabIds: ids });
    showFeedback(t("popup_feedback_discarded", ids.length));
  } else {
    showFeedback(t("popup_feedback_nothing"));
  }
});

// Save session — delegated to the SW so the canonical SESSIONS_KEY in
// background.js is the single source of truth (the prior popup-side
// implementation wrote to a separate `sessions_v1` key that the
// dashboard never read, so saved sessions were invisible there).
document.getElementById("action-save-session").addEventListener("click", async () => {
  const name = t("session_default_name", new Date().toLocaleDateString());
  const res = await sendMessageSafe({ type: "sessions:save", name });
  if (res && res.ok) {
    showFeedback(t("popup_feedback_session_saved"));
  }
});

// Load session — opens an inline picker. We list summaries (no tab
// payloads) for speed, then dispatch `sessions:restore` to the SW so the
// restore survives the popup closing.
const sessionPicker = document.getElementById("session-picker");
const loadSessionBtn = document.getElementById("action-load-session");

/** Pluralised "N tab(s) · <date>" string, reusing the dashboard's keys. */
function formatSessionMeta(count, createdAt) {
  const dt = createdAt ? new Date(createdAt).toLocaleString() : "";
  const key = count === 1 ? "tab_with_date" : "tabs_with_date";
  return t(key, count, dt);
}

function hideSessionPicker(returnFocus) {
  if (!sessionPicker) return;
  sessionPicker.hidden = true;
  sessionPicker.textContent = "";
  // Return focus to the trigger so keyboard users don't lose place.
  if (returnFocus && loadSessionBtn) loadSessionBtn.focus();
}

/**
 * Keyboard handler for the picker. Arrow keys cycle focus across rows,
 * Escape closes and returns focus to the trigger, Enter activates the
 * focused row (browsers do this for `<button>` already, but only when
 * the row has focus — arrow keys via this handler get us there).
 */
function pickerKeydown(e) {
  const rows = Array.from(sessionPicker.querySelectorAll(".session-picker-row"));
  if (!rows.length) {
    if (e.key === "Escape") { e.preventDefault(); hideSessionPicker(true); }
    return;
  }
  const idx = rows.indexOf(document.activeElement);
  if (e.key === "ArrowDown") {
    e.preventDefault();
    const next = idx >= 0 ? rows[(idx + 1) % rows.length] : rows[0];
    next.focus();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    const prev = idx > 0 ? rows[idx - 1] : rows[rows.length - 1];
    prev.focus();
  } else if (e.key === "Home") {
    e.preventDefault(); rows[0].focus();
  } else if (e.key === "End") {
    e.preventDefault(); rows[rows.length - 1].focus();
  } else if (e.key === "Escape") {
    e.preventDefault(); hideSessionPicker(true);
  }
}

async function openSessionPicker() {
  if (!sessionPicker) return;
  // Toggle: clicking the button again with the picker open hides it.
  if (!sessionPicker.hidden) { hideSessionPicker(true); return; }
  const res = await sendMessageSafe({ type: "sessions:list" });
  const sessions = (res && res.sessions) || [];
  sessionPicker.textContent = "";
  if (!sessions.length) {
    const empty = document.createElement("div");
    empty.className = "session-picker-empty";
    empty.textContent = t("empty_no_sessions");
    sessionPicker.appendChild(empty);
  } else {
    // Cap at 8 most-recent — popup is height-constrained; older sessions
    // remain reachable from the dashboard's full session list.
    for (const s of sessions.slice(0, 8)) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "session-picker-row";
      row.setAttribute("role", "option");
      const title = document.createElement("div");
      title.className = "session-picker-title";
      title.textContent = s.name || t("untitled");
      const meta = document.createElement("div");
      meta.className = "session-picker-meta";
      meta.textContent = formatSessionMeta(s.count, s.createdAt);
      row.append(title, meta);
      row.addEventListener("click", async () => {
        const r = await sendMessageSafe({ type: "sessions:restore", id: s.id });
        hideSessionPicker(false);
        if (r && r.ok) {
          showFeedback(t("popup_feedback_session_restored", r.count));
          // Window opens in background; close popup to surface it.
          window.close();
        } else {
          showFeedback(t("popup_feedback_session_restore_failed"));
        }
      });
      sessionPicker.appendChild(row);
    }
  }
  sessionPicker.hidden = false;
  // Move focus into the picker so arrow keys work without an extra tab.
  const firstRow = sessionPicker.querySelector(".session-picker-row");
  if (firstRow) firstRow.focus();
}

if (loadSessionBtn) loadSessionBtn.addEventListener("click", openSessionPicker);
if (sessionPicker) sessionPicker.addEventListener("keydown", pickerKeydown);

// Outside-click dismissal. Listening on `mousedown` (not `click`) so we
// dismiss before any newly-revealed control underneath consumes the
// click. Excludes the picker itself and the trigger (which has its own
// toggle behaviour).
document.addEventListener("mousedown", (e) => {
  if (!sessionPicker || sessionPicker.hidden) return;
  if (e.target.closest("#session-picker")) return;
  if (e.target.closest("#action-load-session")) return;
  hideSessionPicker(false);
});

// Close localhost / IP / *.local tabs — uses the existing background
// handler so logic stays single-sourced (same code the dashboard button
// drives).
const closeLocalBtn = document.getElementById("action-close-local");
if (closeLocalBtn) closeLocalBtn.addEventListener("click", async () => {
  const res = await sendMessageSafe({ type: "tabs:closeLocalAndIpHosts" });
  if (res && res.ok) {
    const n = res.closed || 0;
    if (n > 0) showFeedback(t("popup_feedback_closed_local", n));
    else showFeedback(t("popup_feedback_nothing"));
  }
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
    await new Promise((r) => chrome.tabs.move(sorted[i].id, { index: startIndex + i }, () => { void chrome.runtime.lastError; r(); }));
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
  await sendMessageSafe({ type: "oldTabs:run" });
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
  const res = await sendMessageSafe({ type: "readingQueue:list" });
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
      await sendMessageSafe({ type: "readingQueue:remove", id: item.id });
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
  await sendMessageSafe({
    type: "readingQueue:add",
    url: activeTab.url || activeTab.pendingUrl,
    title: activeTab.title
  });
  if (settings.readLaterCloseTab) {
    chrome.tabs.remove(activeTab.id, () => { void chrome.runtime.lastError; });
  }
  renderReadingQueue();
});

async function init() {
  settings = await loadSettings();
  await initI18n();
  updateTabCount();
  renderReadingQueue();
}

// Refresh cached settings (snooze hours, read-later behaviour, language)
// when they change elsewhere while the popup is open.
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
      if (settings.language !== previousLanguage) {
        await initI18n();
        updateTabCount();
        renderReadingQueue();
      }
    }, 250);
  });
}

init();
