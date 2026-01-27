/* Shared helpers for popup and dashboard */

const MULTI_PART_TLDS = new Set([
  "co.uk",
  "com.au",
  "co.jp",
  "co.nz",
  "com.br",
  "co.in",
  "com.sg",
  "com.mx",
  "com.tr",
  "com.tw",
  "com.hk",
  "com.ar",
  "com.co"
]);

function collapseHostname(hostname) {
  if (!hostname) return "(unknown)";
  if (hostname === "localhost") return hostname;
  if (hostname.includes(":")) return hostname; // IPv6 or host:port
  if (/^\\d{1,3}(\\.\\d{1,3}){3}$/.test(hostname)) return hostname;

  const parts = hostname.split(".").filter(Boolean);
  if (parts.length <= 2) return hostname;

  const last2 = parts.slice(-2).join(".");
  if (MULTI_PART_TLDS.has(last2)) {
    return parts.slice(-3).join(".");
  }

  const last3 = parts.slice(-3).join(".");
  if (MULTI_PART_TLDS.has(last3)) {
    return parts.slice(-4).join(".");
  }

  return last2;
}

function getDomainFromUrl(url, options = {}) {
  const { collapseSubdomains = true } = options;
  if (!url) return "(unknown)";
  try {
    const u = new URL(url);
    if (!u.hostname) return u.protocol.replace(":", "");
    return collapseSubdomains ? collapseHostname(u.hostname) : u.hostname;
  } catch {
    // Handle chrome://, about:blank, view-source:, etc.
    const match = String(url).match(/^([a-zA-Z0-9+.-]+):/);
    return match ? match[1] : "(unknown)";
  }
}

function formatDateTime(ms) {
  if (!ms) return "(unknown)";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "(unknown)";
  return d.toLocaleString();
}

function buildBuckets(tabs, groupsById, options = {}) {
  const buckets = new Map();

  for (const tab of tabs) {
    const domain = getDomainFromUrl(tab.url || tab.pendingUrl, options);
    const groupId = typeof tab.groupId === "number" ? tab.groupId : -1;
    const key = `${groupId}::${domain}`;

    if (!buckets.has(key)) {
      const group = groupsById.get(groupId);
      buckets.set(key, {
        key,
        domain,
        groupId,
        groupTitle: group ? group.title || "(untitled group)" : "(no group)",
        groupColor: group ? group.color || "grey" : "grey",
        tabs: [],
        lastAccessedMax: 0
      });
    }

    const bucket = buckets.get(key);
    bucket.tabs.push(tab);
    if (tab.lastAccessed && tab.lastAccessed > bucket.lastAccessedMax) {
      bucket.lastAccessedMax = tab.lastAccessed;
    }
  }

  const list = Array.from(buckets.values());
  // Oldest last-accessed domain first (ascending by lastAccessedMax)
  list.sort((a, b) => (a.lastAccessedMax || 0) - (b.lastAccessedMax || 0));

  return list;
}

function sortTabsByLastAccessed(tabs) {
  return tabs.slice().sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
}
