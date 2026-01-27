const ANALYTICS_KEY = "tabulaAnalytics";
const ANALYTICS_HISTORY_KEY = "tabulaAnalyticsHistory";

const liveGrid = document.getElementById("live-grid");
const topDomainsList = document.getElementById("top-domains");
const countersList = document.getElementById("automation-counters");
const historyTable = document.getElementById("history-table");
const captureButton = document.getElementById("capture-snapshot");

function formatNumber(value) {
  return new Intl.NumberFormat().format(value);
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
    name.textContent = key;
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

  const table = document.createElement("div");
  table.className = "analytics-table-grid";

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
  for (const text of header) {
    const cell = document.createElement("div");
    cell.className = "analytics-header-cell";
    cell.textContent = text;
    table.appendChild(cell);
  }

  for (const entry of history) {
    const totals = entry.totals || {};
    const row = [
      entry.date || "",
      totals.totalTabs,
      totals.webTabs,
      totals.pinnedTabs,
      totals.groupCount,
      totals.domainCount,
      totals.duplicateTabs,
      totals.oldTabs,
      totals.closeOldTabs
    ];
    for (const value of row) {
      const cell = document.createElement("div");
      cell.className = "analytics-cell";
      cell.textContent = typeof value === "number" ? formatNumber(value) : value || "0";
      table.appendChild(cell);
    }
  }

  historyTable.appendChild(table);
}

async function loadHistory() {
  const data = await chrome.storage.local.get({ [ANALYTICS_HISTORY_KEY]: [] });
  const history = Array.isArray(data[ANALYTICS_HISTORY_KEY]) ? data[ANALYTICS_HISTORY_KEY] : [];
  renderHistory(history.slice(-14).reverse());
}

async function loadLive() {
  const [tabs, groups, settings] = await Promise.all([
    tabsQuery({}),
    tabGroupsQuery({}),
    loadSettings()
  ]);
  const snapshot = computeSnapshot(tabs, groups, settings);
  renderLive(snapshot);
  renderTopDomains(snapshot.domainCounts);
}

async function captureSnapshot() {
  await chrome.runtime.sendMessage({ type: "analytics:snapshot" });
  await loadHistory();
  await loadLive();
}

captureButton.addEventListener("click", () => captureSnapshot());

/* ── Heatmap ── */

function getLocalizedDays() {
  return [t("day_sun"), t("day_mon"), t("day_tue"), t("day_wed"), t("day_thu"), t("day_fri"), t("day_sat")];
}

async function renderHeatmap() {
  const settings = await loadSettings();
  if (!settings.featureHeatmap) return;

  const res = await chrome.runtime.sendMessage({ type: "heatmap:get" });
  if (!res || !res.ok) return;
  const heatmap = res.heatmap || {};
  const panel = document.getElementById("heatmap-panel");
  const grid = document.getElementById("heatmap-grid");
  panel.style.display = "";
  clearElement(grid);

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
      cell.title = t("heatmap_cell", getLocalizedDays()[d], h, count);
      cell.style.backgroundColor = `rgba(76, 175, 80, ${Math.max(0.05, intensity)})`;
      grid.appendChild(cell);
    }
  }
}

async function init() {
  await initI18n();
  await loadLive();
  await renderCounters();
  await loadHistory();
  await renderHeatmap();
}

init();
