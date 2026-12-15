const ANALYTICS_KEY = "tabulaAnalytics";
const ANALYTICS_HISTORY_KEY = "tabulaAnalyticsHistory";

const liveGrid = document.getElementById("live-grid");
const topDomainsList = document.getElementById("top-domains");
const countersList = document.getElementById("automation-counters");
const historyTable = document.getElementById("history-table");
const captureButton = document.getElementById("capture-snapshot");
const statusEl = document.getElementById("analytics-status");
const rangeSelect = document.getElementById("range-select");
const rangeNote = document.getElementById("range-note");

const COUNTER_LABELS = {
  tabsClosedManual: "analytics_counter_tabsClosedManual",
  sessionsSaved: "analytics_counter_sessionsSaved",
  sessionsRestored: "analytics_counter_sessionsRestored",
  duplicatesClosedManual: "analytics_counter_duplicatesClosedManual",
  focusExisting: "analytics_counter_focusExisting",
  duplicatesAutoClosed: "analytics_counter_duplicatesAutoClosed",
  oldTabsDiscarded: "analytics_counter_oldTabsDiscarded",
  oldTabsGrouped: "analytics_counter_oldTabsGrouped",
  closeOldTabsClosed: "analytics_counter_closeOldTabsClosed",
  autoGrouped: "analytics_counter_autoGrouped",
  snoozed: "analytics_counter_snoozed",
  snoozeRestored: "analytics_counter_snoozeRestored",
  domainBudgetClosed: "analytics_counter_domainBudgetClosed",
  tabsDiscarded: "analytics_counter_tabsDiscarded",
  tabsHibernated: "analytics_counter_tabsHibernated",
  tabsHibernateAttempted: "analytics_counter_tabsHibernateAttempted",
  tabsHibernateRefused: "analytics_counter_tabsHibernateRefused"
};

let statusTimer = null;
let analyticsHistory = [];
let currentSnapshot = null;
let rangeDays = 7;

function formatNumber(value) {
  return new Intl.NumberFormat().format(value);
}

function getDateKey(timestamp = Date.now()) {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getEntryDateKey(entry) {
  if (entry && entry.timestamp) return getDateKey(entry.timestamp);
  return entry && (entry.dateLocal || entry.date) || "";
}

function computeSnapshot(tabs, groups, settings) {
  const now = Date.now();
  const webTabs = tabs.filter((tab) => isWebUrl(tab.url || tab.pendingUrl));
  const pinnedTabs = tabs.filter((tab) => tab.pinned);
  const groupedTabs = tabs.filter((tab) => typeof tab.groupId === "number" && tab.groupId >= 0);
  const groupCount = groups.length;
  const ungroupedTabs = tabs.length - groupedTabs.length;

  const domainCounts = new Map();
  for (const tab of webTabs) {
    const domain = getDomainFromUrl(tab.url || tab.pendingUrl, {
      collapseSubdomains: settings.collapseSubdomains
    });
    domainCounts.set(domain, (domainCounts.get(domain) || 0) + 1);
  }

  const normalizedMap = new Map();
  for (const tab of webTabs) {
    const key = normalizeUrl(tab.url || tab.pendingUrl, settings.duplicatesMatchMode || "ignoreTracking");
    if (!key) continue;
    if (!normalizedMap.has(key)) normalizedMap.set(key, []);
    normalizedMap.get(key).push(tab);
  }
  let duplicateGroups = 0;
  let duplicateTabs = 0;
  for (const group of normalizedMap.values()) {
    if (group.length > 1) {
      duplicateGroups += 1;
      duplicateTabs += group.length - 1;
    }
  }

  const oldTabsDays = Math.max(1, Number(settings.oldTabsDays) || 2);
  const closeDays = Math.max(1, Number(settings.closeOldTabsDays) || 7);
  const oldCutoff = now - oldTabsDays * 24 * 60 * 60 * 1000;
  const closeCutoff = now - closeDays * 24 * 60 * 60 * 1000;

  const oldTabs = tabs.filter((tab) => tab.lastAccessed && tab.lastAccessed < oldCutoff).length;
  const closeOldTabs = tabs.filter((tab) => tab.lastAccessed && tab.lastAccessed < closeCutoff).length;

  return {
    timestamp: now,
    totals: {
      totalTabs: tabs.length,
      webTabs: webTabs.length,
      pinnedTabs: pinnedTabs.length,
      groupedTabs: groupedTabs.length,
      ungroupedTabs,
      groupCount,
      domainCount: domainCounts.size,
      duplicateGroups,
      duplicateTabs,
      oldTabs,
      closeOldTabs
    },
    domainCounts
  };
}

function renderLive(snapshot) {
  clearElement(liveGrid);
  const items = [
    { label: t("analytics_total_tabs"), value: snapshot.totals.totalTabs },
    { label: t("analytics_web_tabs"), value: snapshot.totals.webTabs },
    { label: t("analytics_pinned_tabs"), value: snapshot.totals.pinnedTabs },
    { label: t("analytics_groups"), value: snapshot.totals.groupCount },
    { label: t("analytics_domains"), value: snapshot.totals.domainCount },
    { label: t("analytics_duplicates"), value: snapshot.totals.duplicateTabs },
    { label: t("analytics_old_tabs"), value: snapshot.totals.oldTabs },
    { label: t("analytics_close_old"), value: snapshot.totals.closeOldTabs }
  ];

  for (const item of items) {
    const card = document.createElement("div");
    card.className = "analytics-card";
    const value = document.createElement("div");
    value.className = "analytics-value";
    value.textContent = formatNumber(item.value);
    const label = document.createElement("div");
    label.className = "analytics-label";
    label.textContent = item.label;
    card.appendChild(value);
    card.appendChild(label);
    liveGrid.appendChild(card);
  }
}

function renderTopDomains(domainCounts) {
  clearElement(topDomainsList);
  if (!domainCounts.size) {
    const empty = document.createElement("div");
    empty.className = "panel-item";
    empty.textContent = t("empty_no_web_tabs");
    topDomainsList.appendChild(empty);
    return;
  }

  const sorted = Array.from(domainCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  for (const [domain, count] of sorted) {
    const item = document.createElement("div");
    item.className = "panel-item";
    const name = document.createElement("div");
    name.textContent = domain;
    const meta = document.createElement("div");
    meta.className = "panel-item-meta";
    meta.textContent = t("analytics_tabs_count", formatNumber(count));
    item.appendChild(name);
    item.appendChild(meta);
    topDomainsList.appendChild(item);
  }
}

function buildDomainCountsFromHistory(history) {
  const counts = new Map();
  for (const entry of history) {
    const list = Array.isArray(entry.topDomains) ? entry.topDomains : [];
    for (const item of list) {
      if (!item || !item.domain) continue;
      counts.set(item.domain, (counts.get(item.domain) || 0) + (item.count || 0));
    }
  }
  return counts;
}

function renderTopDomainsForRange(history) {
  const counts = buildDomainCountsFromHistory(history);
  const todayKey = getDateKey();
  const hasToday = history.some((entry) => getEntryDateKey(entry) === todayKey);
  if (!hasToday && currentSnapshot && currentSnapshot.domainCounts) {
    for (const [domain, count] of currentSnapshot.domainCounts.entries()) {
      counts.set(domain, (counts.get(domain) || 0) + count);
    }
  }
  renderTopDomains(counts);
}

async function renderCounters() {
  const data = await chrome.storage.local.get({ [ANALYTICS_KEY]: {} });
  const counters = data[ANALYTICS_KEY] || {};
  clearElement(countersList);

  const entries = Object.entries(counters).filter(([key]) => key !== "updatedAt");
  if (!entries.length) {
    const empty = document.createElement("div");
    empty.className = "panel-item";
    empty.textContent = t("empty_no_counters");
    countersList.appendChild(empty);
    return;
  }

  for (const [key, value] of entries.sort((a, b) => b[1] - a[1])) {
    const item = document.createElement("div");
    item.className = "panel-item";
    const name = document.createElement("div");
    const labelKey = COUNTER_LABELS[key];
    let label = labelKey ? t(labelKey) : key;
    if (labelKey && label === labelKey) label = key;
    name.textContent = label;
    const meta = document.createElement("div");
    meta.className = "panel-item-meta";
    meta.textContent = formatNumber(value);
    item.appendChild(name);
    item.appendChild(meta);
    countersList.appendChild(item);
  }
}

function renderHistory(history) {
  clearElement(historyTable);
  if (!history.length) {
    const empty = document.createElement("div");
    empty.className = "panel-item";
    empty.textContent = t("empty_no_history");
    historyTable.appendChild(empty);
    return;
  }

  const table = document.createElement("table");
  table.className = "analytics-table";
  table.setAttribute("role", "table");

  const caption = document.createElement("caption");
  caption.className = "sr-only";
  caption.textContent = t("analytics_history");
  table.appendChild(caption);

  const header = [
    t("analytics_header_date"),
    t("analytics_header_total"),
    t("analytics_header_web"),
    t("analytics_header_pinned"),
    t("analytics_header_groups"),
    t("analytics_header_domains"),
    t("analytics_header_duplicates"),
    t("analytics_header_old"),
    t("analytics_header_close_old")
  ];
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const text of header) {
    const cell = document.createElement("th");
    cell.className = "analytics-header-cell";
    cell.scope = "col";
    cell.textContent = text;
    headRow.appendChild(cell);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");

  for (const entry of history) {
    const totals = entry.totals || {};
    const row = [
      formatHistoryDate(entry),
      totals.totalTabs,
      totals.webTabs,
      totals.pinnedTabs,
      totals.groupCount,
      totals.domainCount,
      totals.duplicateTabs,
      totals.oldTabs,
      totals.closeOldTabs
    ];
    const tr = document.createElement("tr");
    for (const value of row) {
      const cell = document.createElement("td");
      cell.className = "analytics-cell";
      cell.textContent = typeof value === "number" ? formatNumber(value) : value || "0";
      tr.appendChild(cell);
    }
    tbody.appendChild(tr);
  }

  table.appendChild(tbody);
  historyTable.appendChild(table);
}

function formatHistoryDate(entry) {
  if (entry && entry.timestamp) {
    const d = new Date(entry.timestamp);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString();
  }
  const raw = entry && (entry.dateLocal || entry.date);
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parts = raw.split("-");
    const year = Number(parts[0]);
    const month = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    const d = new Date(year, month, day);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString();
  }
  return raw || "";
}

function filterHistoryByRange(history, days) {
  if (!days || !history.length) return history.slice();
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - (days - 1));
  const cutoffMs = cutoff.getTime();
  return history.filter((entry) => {
    const ts = entry && entry.timestamp;
    if (typeof ts === "number") return ts >= cutoffMs;
    return false;
  });
}

function updateRangeNote() {
  if (!rangeNote) return;
  rangeNote.textContent = t("analytics_range_note", rangeDays);
}

function applyRange() {
  const filtered = filterHistoryByRange(analyticsHistory, rangeDays);
  const sorted = filtered.slice().sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  renderHistory(sorted);
  renderTopDomainsForRange(filtered);
  renderHeatmap(rangeDays);
  updateRangeNote();
}

async function loadHistory() {
  const data = await chrome.storage.local.get({ [ANALYTICS_HISTORY_KEY]: [] });
  analyticsHistory = Array.isArray(data[ANALYTICS_HISTORY_KEY]) ? data[ANALYTICS_HISTORY_KEY] : [];
  applyRange();
}

async function loadLive() {
  const [tabs, groups, settings] = await Promise.all([
    tabsQuery({}),
    tabGroupsQuery({}),
    loadSettings()
  ]);
  const snapshot = computeSnapshot(tabs, groups, settings);
  currentSnapshot = snapshot;
  renderLive(snapshot);
  if (analyticsHistory.length) {
    applyRange();
  } else {
    renderTopDomains(snapshot.domainCounts);
  }
}

async function captureSnapshot() {
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ type: "analytics:snapshot" });
  } catch (err) {
    console.warn("analytics:snapshot failed", err);
  }
  if (!res || !res.ok) {
    showStatus(t("analytics_snapshot_failed"), "error");
    return;
  }
  await loadHistory();
  await loadLive();
}

captureButton.addEventListener("click", () => captureSnapshot());

/* ── Heatmap ── */

function getLocalizedDays() {
  return [t("day_sun"), t("day_mon"), t("day_tue"), t("day_wed"), t("day_thu"), t("day_fri"), t("day_sat")];
}

async function renderHeatmap(rangeDays) {
  const settings = await loadSettings();
  if (!settings.featureHeatmap) return;

  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ type: "heatmap:get", rangeDays });
  } catch (err) {
    console.warn("heatmap:get failed", err);
  }
  if (!res || !res.ok) return;
  const heatmap = res.heatmap || {};
  const panel = document.getElementById("heatmap-panel");
  const grid = document.getElementById("heatmap-grid");
  const summary = document.getElementById("heatmap-summary");
  panel.style.display = "";
  clearElement(grid);
  if (summary) clearElement(summary);

  // Find max for color scaling
  let max = 1;
  for (const v of Object.values(heatmap)) {
    if (v > max) max = v;
  }

  // Header row: empty + hours
  const headerEmpty = document.createElement("div");
  headerEmpty.className = "heatmap-label";
  headerEmpty.textContent = "";
  grid.appendChild(headerEmpty);
  for (let h = 0; h < 24; h++) {
    const cell = document.createElement("div");
    cell.className = "heatmap-hour-label";
    cell.textContent = String(h).padStart(2, "0");
    grid.appendChild(cell);
  }

  // Day rows
  for (let d = 0; d < 7; d++) {
    const label = document.createElement("div");
    label.className = "heatmap-label";
    label.textContent = getLocalizedDays()[d];
    grid.appendChild(label);

    for (let h = 0; h < 24; h++) {
      const key = `${d}:${h}`;
      const count = heatmap[key] || 0;
      const intensity = count / max;
      const cell = document.createElement("div");
      cell.className = "heatmap-cell";
      const label = t("heatmap_cell", getLocalizedDays()[d], h, count);
      cell.title = label;
      cell.setAttribute("aria-label", label);
      cell.setAttribute("role", "img");
      cell.style.backgroundColor = `rgba(76, 175, 80, ${Math.max(0.05, intensity)})`;
      grid.appendChild(cell);
    }
  }

  if (summary) {
    const entries = [];
    for (const [key, value] of Object.entries(heatmap)) {
      if (!value) continue;
      const parts = key.split(":");
      const day = Number(parts[0]);
      const hour = Number(parts[1]);
      if (Number.isNaN(day) || Number.isNaN(hour)) continue;
      entries.push({ day, hour, count: value });
    }
    entries.sort((a, b) => b.count - a.count);
    const title = document.createElement("div");
    title.className = "heatmap-summary-title";
    title.textContent = t("heatmap_top_hours");
    summary.appendChild(title);

    if (!entries.length) {
      const empty = document.createElement("div");
      empty.className = "heatmap-summary-empty";
      empty.textContent = t("heatmap_top_hours_empty");
      summary.appendChild(empty);
    } else {
      const list = document.createElement("ul");
      list.className = "heatmap-summary-list";
      for (const item of entries.slice(0, 5)) {
        const li = document.createElement("li");
        li.textContent = t("heatmap_cell", getLocalizedDays()[item.day], item.hour, item.count);
        list.appendChild(li);
      }
      summary.appendChild(list);
    }
  }
}

function showStatus(message, type) {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.hidden = false;
  statusEl.classList.toggle("status-message--error", type === "error");
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusEl.hidden = true;
    statusEl.classList.remove("status-message--error");
  }, 4000);
}

async function loadRangePreference() {
  rangeDays = Number(await getLocal("analyticsRangeDays", 7)) || 7;
  if (rangeSelect) rangeSelect.value = String(rangeDays);
  updateRangeNote();
}

if (rangeSelect) {
  rangeSelect.addEventListener("change", async () => {
    rangeDays = Number(rangeSelect.value) || 7;
    await setLocal("analyticsRangeDays", rangeDays);
    applyRange();
  });
}

/* ── Hibernation activity panel ──
   Reads recent `hibernate:auto` events from the activity log and renders:
   - Summary tile: 24h attempted / succeeded / refused.
   - Refusal-reason histogram: top reason strings ranked by count over the
     last 100 events (capped to keep the storage payload bounded).
   - Recent cycles list: timestamp + level + counts per cycle.
   Source-of-truth is the activity log (one entry per cycle with the full
   breakdown) rather than the analytics counters, so we get the per-event
   refusal-reason map that the counters can't represent.

   All cell content goes through `textContent` (never innerHTML) because
   refusal-reason strings come from `chrome.tabs.discard()` errors and
   should be treated as untrusted user-visible data. */

const hibernateSummaryEl = document.getElementById("hibernate-summary");
const hibernateRefusalsEl = document.getElementById("hibernate-refusals");
const hibernateRecentEl = document.getElementById("hibernate-recent");

function makeStatTile(label, value, hint) {
  const el = document.createElement("div");
  el.className = "stat-tile";
  const labelEl = document.createElement("div");
  labelEl.className = "stat-label";
  labelEl.textContent = label;
  const valueEl = document.createElement("div");
  valueEl.className = "stat-value";
  valueEl.textContent = value;
  el.appendChild(labelEl);
  el.appendChild(valueEl);
  if (hint) {
    const hintEl = document.createElement("div");
    hintEl.className = "stat-hint";
    hintEl.textContent = hint;
    el.appendChild(hintEl);
  }
  return el;
}

function clearChildren(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

async function renderHibernatePanel() {
  if (!hibernateSummaryEl) return;
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ type: "activityLog:list" });
  } catch (err) {
    console.warn("activityLog:list failed", err);
  }
  const log = (res && res.ok && Array.isArray(res.log)) ? res.log : [];
  const events = log.filter(e => e && e.action === "hibernate:auto");

  const since24h = Date.now() - 24 * 60 * 60 * 1000;
  let attempted24h = 0;
  let succeeded24h = 0;
  let refused24h = 0;
  const refusalCounts = new Map();
  for (const ev of events) {
    const d = ev.details || {};
    if ((ev.timestamp || 0) >= since24h) {
      attempted24h += d.attempted || 0;
      succeeded24h += d.succeeded || 0;
      refused24h += d.refused || 0;
    }
    if (d.refusals && typeof d.refusals === "object") {
      for (const [reason, count] of Object.entries(d.refusals)) {
        refusalCounts.set(reason, (refusalCounts.get(reason) || 0) + count);
      }
    }
  }

  // Summary tiles
  clearChildren(hibernateSummaryEl);
  hibernateSummaryEl.appendChild(makeStatTile("Attempted (24h)", formatNumber(attempted24h)));
  hibernateSummaryEl.appendChild(makeStatTile("Discarded (24h)", formatNumber(succeeded24h)));
  hibernateSummaryEl.appendChild(makeStatTile(
    "Refused (24h)",
    formatNumber(refused24h),
    attempted24h > 0 ? `${Math.round((refused24h / attempted24h) * 100)}% refusal` : ""
  ));

  // Refusal histogram
  clearChildren(hibernateRefusalsEl);
  const sorted = [...refusalCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (!sorted.length) {
    const empty = document.createElement("div");
    empty.className = "panel-empty";
    empty.textContent = t("analytics_hibernate_no_refusals");
    hibernateRefusalsEl.appendChild(empty);
  } else {
    const maxCount = sorted[0][1];
    for (const [reason, count] of sorted) {
      const row = document.createElement("div");
      row.className = "panel-list-row";

      const labelEl = document.createElement("div");
      labelEl.className = "panel-list-label";
      labelEl.style.fontFamily = "ui-monospace, SFMono-Regular, monospace";
      labelEl.style.fontSize = "0.85em";
      labelEl.textContent = reason || t("analytics_unknown_reason");

      const barEl = document.createElement("div");
      barEl.className = "panel-list-bar";
      const pct = Math.max(2, Math.round((count / maxCount) * 100));
      barEl.style.background = `linear-gradient(to right, var(--color-accent, #4a90e2) ${pct}%, transparent ${pct}%)`;
      barEl.style.height = "4px";
      barEl.style.flex = "1";
      barEl.style.minWidth = "80px";
      barEl.style.borderRadius = "2px";

      const valueEl = document.createElement("div");
      valueEl.className = "panel-list-value";
      valueEl.textContent = formatNumber(count);

      row.appendChild(labelEl);
      row.appendChild(barEl);
      row.appendChild(valueEl);
      hibernateRefusalsEl.appendChild(row);
    }
  }

  // Recent cycles (last 10)
  clearChildren(hibernateRecentEl);
  const recent = events.slice(-10).reverse();
  if (!recent.length) {
    const empty = document.createElement("div");
    empty.className = "panel-empty";
    empty.textContent = t("analytics_hibernate_no_cycles");
    hibernateRecentEl.appendChild(empty);
  } else {
    for (const ev of recent) {
      const d = ev.details || {};
      const ts = ev.timestamp ? new Date(ev.timestamp).toLocaleTimeString() : "-";
      const row = document.createElement("div");
      row.className = "panel-list-row";

      const tsEl = document.createElement("div");
      tsEl.className = "panel-list-label";
      tsEl.textContent = ts;

      const levelEl = document.createElement("div");
      levelEl.className = "panel-list-meta";
      levelEl.textContent = t("analytics_hibernate_level", d.reason || "-");

      const countsEl = document.createElement("div");
      countsEl.className = "panel-list-meta";
      countsEl.textContent = t("analytics_hibernate_counts", formatNumber(d.attempted || 0), formatNumber(d.succeeded || 0), formatNumber(d.refused || 0));

      row.appendChild(tsEl);
      row.appendChild(levelEl);
      row.appendChild(countsEl);
      hibernateRecentEl.appendChild(row);
    }
  }
}

async function init() {
  await initI18n();
  await loadRangePreference();
  await loadLive();
  await renderCounters();
  await loadHistory();
  await renderHibernatePanel();
}

init();
