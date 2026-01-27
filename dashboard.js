let currentBuckets = [];
let refreshTimer = null;

const bucketList = document.getElementById("bucket-list");
const scopeSelect = document.getElementById("scope-select");
const refreshButton = document.getElementById("refresh");
const searchInput = document.getElementById("search-input");
const minTabsInput = document.getElementById("min-tabs-input");
const collapseToggle = document.getElementById("collapse-toggle");

function tabsQuery(query) {
  return new Promise((resolve) => chrome.tabs.query(query, resolve));
}

function tabGroupsQuery(query) {
  return new Promise((resolve) => chrome.tabGroups.query(query, resolve));
}

function getCurrentWindowId() {
  return new Promise((resolve) => {
    chrome.windows.getCurrent({}, (win) => resolve(win.id));
  });
}

function saveScope(value) {
  try {
    localStorage.setItem("tabOrganizerScope", value);
  } catch {
    // ignore storage errors
  }
}

function saveSearch(value) {
  try {
    localStorage.setItem("tabOrganizerSearch", value);
  } catch {
    // ignore storage errors
  }
}

function saveMinTabs(value) {
  try {
    localStorage.setItem("tabOrganizerMinTabs", String(value));
  } catch {
    // ignore storage errors
  }
}

function saveCollapseSubdomains(value) {
  try {
    localStorage.setItem("tabOrganizerCollapseSubdomains", String(value));
  } catch {
    // ignore storage errors
  }
}

function loadScope() {
  try {
    return localStorage.getItem("tabOrganizerScope") || "all";
  } catch {
    return "all";
  }
}

function loadSearch() {
  try {
    return localStorage.getItem("tabOrganizerSearch") || "";
  } catch {
    return "";
  }
}

function loadMinTabs() {
  try {
    const raw = localStorage.getItem("tabOrganizerMinTabs");
    const value = raw ? Number(raw) : 1;
    return Number.isFinite(value) && value > 0 ? value : 1;
  } catch {
    return 1;
  }
}

function loadCollapseSubdomains() {
  try {
    const raw = localStorage.getItem("tabOrganizerCollapseSubdomains");
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

async function loadData() {
  const scope = scopeSelect.value;
  let windowId;

  if (scope === "current") {
    windowId = await getCurrentWindowId();
  }

  const [tabs, groups] = await Promise.all([
    tabsQuery(windowId ? { windowId } : {}),
    tabGroupsQuery(windowId ? { windowId } : {})
  ]);

  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const collapseSubdomains = loadCollapseSubdomains();
  currentBuckets = buildBuckets(tabs, groupsById, { collapseSubdomains });
  render();
}

function render() {
  bucketList.innerHTML = "";

  const searchTerm = searchInput.value.trim().toLowerCase();
  const minTabs = Number(minTabsInput.value) || 1;

  const filteredBuckets = currentBuckets.filter((bucket) => {
    if (bucket.tabs.length < minTabs) return false;
    if (!searchTerm) return true;
    if (bucket.domain.toLowerCase().includes(searchTerm)) return true;
    if (bucket.groupTitle.toLowerCase().includes(searchTerm)) return true;
    return bucket.tabs.some((tab) => {
      const title = (tab.title || "").toLowerCase();
      const url = (tab.url || tab.pendingUrl || "").toLowerCase();
      return title.includes(searchTerm) || url.includes(searchTerm);
    });
  });

  if (!filteredBuckets.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "No tabs match this filter.";
    bucketList.appendChild(empty);
    return;
  }

  for (const bucket of filteredBuckets) {
    const details = document.createElement("details");

    const summary = document.createElement("summary");

    const titleWrap = document.createElement("div");
    titleWrap.className = "bucket-title";

    const title = document.createElement("strong");
    title.textContent = bucket.domain;

    const badges = document.createElement("div");
    badges.className = "badges";

    const groupBadge = document.createElement("span");
    groupBadge.className = "badge";
    const colorDot = document.createElement("span");
    colorDot.className = "group-color";
    colorDot.style.background = bucket.groupColor;
    groupBadge.appendChild(colorDot);
    groupBadge.appendChild(document.createTextNode(bucket.groupTitle));
    badges.appendChild(groupBadge);

    const countBadge = document.createElement("span");
    countBadge.className = "badge";
    countBadge.textContent = `${bucket.tabs.length} tab${bucket.tabs.length === 1 ? "" : "s"}`;
    badges.appendChild(countBadge);

    const pinnedCount = bucket.tabs.filter((t) => t.pinned).length;
    if (pinnedCount) {
      const pinBadge = document.createElement("span");
      pinBadge.className = "badge";
      pinBadge.textContent = `${pinnedCount} pinned`;
      badges.appendChild(pinBadge);
    }

    const meta = document.createElement("div");
    meta.className = "bucket-meta";
    meta.textContent = `Last accessed: ${formatDateTime(bucket.lastAccessedMax)}`;

    titleWrap.appendChild(title);
    titleWrap.appendChild(badges);
    titleWrap.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "bucket-actions";

    const closeAll = document.createElement("button");
    closeAll.textContent = "Close domain";
    closeAll.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      closeBucket(bucket);
    });

    actions.appendChild(closeAll);

    summary.appendChild(titleWrap);
    summary.appendChild(actions);

    details.appendChild(summary);

    const tabList = document.createElement("div");
    tabList.className = "tab-list";

    const sortedTabs = sortTabsByLastAccessed(bucket.tabs);
    const template = document.getElementById("tab-row-template");

    for (const tab of sortedTabs) {
      const row = template.content.firstElementChild.cloneNode(true);
      const titleEl = row.querySelector(".tab-title");
      const metaEl = row.querySelector(".tab-meta");
      const focusBtn = row.querySelector(".tab-focus");
      const closeBtn = row.querySelector(".tab-close");

      titleEl.textContent = tab.title || "(untitled)";
      titleEl.addEventListener("click", () => focusTab(tab));

      const parts = [
        formatDateTime(tab.lastAccessed),
        tab.url || tab.pendingUrl || "(no url)"
      ];
      metaEl.textContent = parts.join(" | ");

      if (tab.pinned) {
        const pin = document.createElement("span");
        pin.className = "pinned";
        pin.textContent = "PINNED";
        titleEl.appendChild(pin);
      }

      focusBtn.addEventListener("click", () => focusTab(tab));
      closeBtn.addEventListener("click", () => closeTab(tab));

      tabList.appendChild(row);
    }

    details.appendChild(tabList);
    bucketList.appendChild(details);
  }
}

function closeBucket(bucket) {
  const ids = bucket.tabs.map((t) => t.id).filter(Boolean);
  if (!ids.length) return;
  chrome.tabs.remove(ids, () => loadData());
}

function closeTab(tab) {
  if (!tab.id) return;
  chrome.tabs.remove(tab.id, () => loadData());
}

function focusTab(tab) {
  if (!tab.id) return;
  chrome.windows.update(tab.windowId, { focused: true }, () => {
    chrome.tabs.update(tab.id, { active: true });
  });
}

function scheduleRefresh() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    loadData();
  }, 200);
}

scopeSelect.value = loadScope();
searchInput.value = loadSearch();
minTabsInput.value = String(loadMinTabs());
collapseToggle.checked = loadCollapseSubdomains();

scopeSelect.addEventListener("change", () => {
  saveScope(scopeSelect.value);
  loadData();
});

searchInput.addEventListener("input", () => {
  saveSearch(searchInput.value);
  render();
});

minTabsInput.addEventListener("input", () => {
  const value = Number(minTabsInput.value) || 1;
  minTabsInput.value = String(value < 1 ? 1 : value);
  saveMinTabs(minTabsInput.value);
  render();
});

collapseToggle.addEventListener("change", () => {
  saveCollapseSubdomains(collapseToggle.checked);
  loadData();
});

refreshButton.addEventListener("click", loadData);

chrome.tabs.onCreated.addListener(scheduleRefresh);
chrome.tabs.onRemoved.addListener(scheduleRefresh);
chrome.tabs.onUpdated.addListener(scheduleRefresh);
chrome.tabs.onActivated.addListener(scheduleRefresh);

if (chrome.tabGroups && chrome.tabGroups.onUpdated) {
  chrome.tabGroups.onUpdated.addListener(scheduleRefresh);
}

loadData();
