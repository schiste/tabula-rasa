const activityList = document.getElementById("activity-list");
const searchInput = document.getElementById("activity-search");
const exportButton = document.getElementById("activity-export");
const clearButton = document.getElementById("activity-clear");
const closedHistoryList = document.getElementById("closed-history-list");
const closedHistoryClearButton = document.getElementById("closed-history-clear");

let allEvents = [];
let sortKey = "timestamp";
let sortAsc = false; // newest first by default

const ACTION_LABELS = {
  "tab:created": "activity_action_tab_created",
  "tab:closed": "activity_action_tab_closed",
  domainBudget: "activity_action_domain_budget",
  "readingQueue:add": "activity_action_reading_queue_add",
  "pinnedGuardian:repin": "activity_action_pinned_guardian_repin",
  "discard:bulk": "activity_action_discard_bulk",
  "workspace:save": "activity_action_workspace_save",
  "workspace:restore": "activity_action_workspace_restore",
  "windowProfile:save": "activity_action_window_profile_save",
  "windowProfile:restore": "activity_action_window_profile_restore",
  "shortcut:closeDuplicates": "activity_action_shortcut_close_duplicates"
};

function getActionLabel(action) {
  if (!action) return "";
  const key = ACTION_LABELS[action];
  if (!key) return action;
  const label = t(key);
  return label === key ? action : label;
}

async function loadEvents() {
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ type: "activityLog:list" });
  } catch (err) {
    console.warn("activityLog:list failed", err);
  }
  allEvents = (res && res.ok && Array.isArray(res.log)) ? res.log : [];
  renderEvents();
}

function compareEvents(a, b) {
  let va, vb;
  if (sortKey === "timestamp") {
    va = a.timestamp || 0;
    vb = b.timestamp || 0;
  } else if (sortKey === "action") {
    va = getActionLabel(a.action).toLowerCase();
    vb = getActionLabel(b.action).toLowerCase();
    const cmp = va.localeCompare(vb);
    return sortAsc ? cmp : -cmp;
  } else {
    va = JSON.stringify(a.details || {}).toLowerCase();
    vb = JSON.stringify(b.details || {}).toLowerCase();
    const cmp = va.localeCompare(vb);
    return sortAsc ? cmp : -cmp;
  }
  return sortAsc ? va - vb : vb - va;
}

function sortArrow(key) {
  if (sortKey !== key) return "";
  return sortAsc ? " \u25B2" : " \u25BC";
}

function renderEvents() {
  clearElement(activityList);
  const term = (searchInput.value || "").toLowerCase();
  const filtered = term
    ? allEvents.filter((e) => {
        const text = `${e.action} ${JSON.stringify(e.details || {})}`.toLowerCase();
        return text.includes(term);
      })
    : allEvents;

  if (!filtered.length) {
    activityList.appendChild(
      createEmptyState("\u23F1", t("empty_no_events"), t("empty_no_events_hint"))
    );
    return;
  }

  const sorted = filtered.slice(0, 500).sort(compareEvents);

  const list = document.createElement("div");
  list.className = "activity-list";

  for (const event of sorted) {
    const row = document.createElement("div");
    row.className = "activity-row";

    const info = document.createElement("div");
    info.className = "activity-info-inline";

    const date = document.createElement("span");
    date.className = "activity-date";
    date.textContent = formatDateTime(event.timestamp);

    const action = document.createElement("span");
    action.className = "activity-title-inline";
    action.textContent = getActionLabel(event.action);

    info.appendChild(date);
    info.appendChild(action);

    const detailsText = event.details ? JSON.stringify(event.details) : "";
    if (detailsText) {
      const detail = document.createElement("span");
      detail.className = "activity-url-inline";
      const displayText = detailsText.length > 80 ? detailsText.slice(0, 80) + "…" : detailsText;
      detail.textContent = displayText;
      if (detailsText.length > 80) detail.title = detailsText;
      info.appendChild(detail);
    }

    row.appendChild(info);
    list.appendChild(row);
  }

  activityList.appendChild(list);
}

searchInput.addEventListener("input", renderEvents);

exportButton.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(allEvents, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const date = new Date().toISOString().slice(0, 10);
  a.download = t("activity_export_filename", date);
  a.click();
  URL.revokeObjectURL(url);
});

clearButton.addEventListener("click", async () => {
  try {
    await chrome.runtime.sendMessage({ type: "activityLog:clear" });
  } catch (err) {
    console.warn("activityLog:clear failed", err);
  }
  allEvents = [];
  renderEvents();
});

/* ── Closed Tab History ── */

async function loadClosedHistory() {
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ type: "closedHistory:list" });
  } catch (err) {
    console.warn("closedHistory:list failed", err);
  }
  const history = (res && res.ok && Array.isArray(res.history)) ? res.history : [];
  renderClosedHistory(history);
}

function renderClosedHistory(history) {
  clearElement(closedHistoryList);
  if (!history.length) {
    closedHistoryList.appendChild(
      createEmptyState("\u{1F5D1}", t("empty_no_closed"), t("empty_no_closed_hint"))
    );
    return;
  }
  for (const entry of history.slice(0, 20)) {
    const row = document.createElement("div");
    row.className = "activity-row";

    const info = document.createElement("div");
    info.className = "activity-info-inline";

    const date = document.createElement("span");
    date.className = "activity-date";
    date.textContent = formatDateTime(entry.closedAt);

    const title = document.createElement("span");
    title.className = "activity-title-inline";
    title.textContent = entry.title || entry.url;

    info.appendChild(date);
    info.appendChild(title);

    if (entry.url) {
      const url = document.createElement("span");
      url.className = "activity-url-inline";
      const displayUrl = entry.url.length > 60 ? entry.url.slice(0, 60) + "…" : entry.url;
      url.textContent = displayUrl;
      url.title = entry.url;
      info.appendChild(url);
    }

    const actions = document.createElement("div");
    actions.className = "activity-actions";
    const btn = document.createElement("button");
    btn.textContent = t("btn_restore");
    btn.setAttribute("data-tooltip", t("tooltip_restore_closed"));
    btn.addEventListener("click", async () => {
      try {
        await chrome.runtime.sendMessage({ type: "closedHistory:restore", id: entry.id });
      } catch (err) {
        console.warn("closedHistory:restore failed", err);
      }
      loadClosedHistory();
    });
    actions.appendChild(btn);

    row.appendChild(info);
    row.appendChild(actions);
    closedHistoryList.appendChild(row);
  }
}

closedHistoryClearButton.addEventListener("click", async () => {
  try {
    await chrome.runtime.sendMessage({ type: "closedHistory:clear" });
  } catch (err) {
    console.warn("closedHistory:clear failed", err);
  }
  renderClosedHistory([]);
});

async function init() {
  await initI18n();
  loadClosedHistory();
  loadEvents();
}

init();
