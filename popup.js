const MAX_BUCKETS = 8;
let currentBuckets = [];

function loadCollapseSetting() {
  try {
    const raw = localStorage.getItem("tabOrganizerCollapseSubdomains");
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

function tabsQuery(query) {
  return new Promise((resolve) => chrome.tabs.query(query, resolve));
}

function tabGroupsQuery(query) {
  return new Promise((resolve) => chrome.tabGroups.query(query, resolve));
}

async function loadData() {
  const [tabs, groups] = await Promise.all([
    tabsQuery({}),
    tabGroupsQuery({})
  ]);

  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const collapseSubdomains = loadCollapseSetting();
  currentBuckets = buildBuckets(tabs, groupsById, { collapseSubdomains });
  render();
}

function render() {
  const list = document.getElementById("domain-list");
  list.innerHTML = "";

  if (!currentBuckets.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "No tabs found.";
    list.appendChild(empty);
    return;
  }

  const buckets = currentBuckets.slice(0, MAX_BUCKETS);
  for (const bucket of buckets) {
    const item = document.createElement("div");
    item.className = "domain-item";

    const meta = document.createElement("div");
    meta.className = "domain-meta";

    const name = document.createElement("div");
    name.className = "domain-name";
    name.textContent = bucket.domain;

    const count = document.createElement("span");
    count.className = "pill";
    count.textContent = `${bucket.tabs.length} tab${bucket.tabs.length === 1 ? "" : "s"}`;
    name.appendChild(count);

    const pinnedCount = bucket.tabs.filter((t) => t.pinned).length;
    if (pinnedCount) {
      const pin = document.createElement("span");
      pin.className = "pill";
      pin.textContent = `${pinnedCount} pinned`;
      name.appendChild(pin);
    }

    const sub = document.createElement("div");
    sub.className = "domain-sub";
    sub.textContent = `${bucket.groupTitle} | last: ${formatDateTime(bucket.lastAccessedMax)}`;

    meta.appendChild(name);
    meta.appendChild(sub);

    const closeButton = document.createElement("button");
    closeButton.textContent = "Close domain";
    closeButton.addEventListener("click", (event) => {
      event.preventDefault();
      closeBucket(bucket);
    });

    item.appendChild(meta);
    item.appendChild(closeButton);
    list.appendChild(item);
  }
}

function closeBucket(bucket) {
  const ids = bucket.tabs.map((t) => t.id).filter(Boolean);
  if (!ids.length) return;
  chrome.tabs.remove(ids, () => loadData());
}

document.getElementById("refresh").addEventListener("click", loadData);

document.getElementById("open-dashboard").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
});

loadData();
