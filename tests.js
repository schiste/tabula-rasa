/* Simple test runner — no dependencies */
const output = document.getElementById("output");
const summaryEl = document.getElementById("summary");
let passed = 0;
let failed = 0;
let skipped = 0;

function assert(condition, label) {
  if (condition) {
    passed++;
    output.appendChild(mkLine("pass", `✓ ${label}`));
  } else {
    failed++;
    output.appendChild(mkLine("fail", `✗ ${label}`));
  }
}

function skip(label) {
  skipped++;
  output.appendChild(mkLine("skip", `↷ ${label}`));
}

function assertEqual(actual, expected, label) {
  const ok = actual === expected;
  if (!ok) {
    label += ` (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`;
  }
  assert(ok, label);
}

function mkLine(cls, text) {
  const el = document.createElement("pre");
  el.className = cls;
  el.textContent = text;
  return el;
}

function section(name) {
  const el = document.createElement("pre");
  el.textContent = `\n── ${name} ──`;
  el.style.color = "#90caf9";
  output.appendChild(el);
}

/* ── normalizeUrl ── */
section("normalizeUrl");

assertEqual(normalizeUrl(null), null, "null returns null");
assertEqual(normalizeUrl(""), null, "empty returns null");
assertEqual(normalizeUrl("chrome://settings"), null, "chrome:// returns null");
assertEqual(normalizeUrl("about:blank"), null, "about: returns null");

assertEqual(
  normalizeUrl("https://example.com/page", "exact"),
  "https://example.com/page",
  "exact mode preserves path"
);

assertEqual(
  normalizeUrl("https://example.com/page#section", "ignoreHash"),
  "https://example.com/page",
  "ignoreHash strips hash"
);

assertEqual(
  normalizeUrl("https://example.com/page?a=1&b=2", "ignoreQuery"),
  "https://example.com/page",
  "ignoreQuery strips query"
);

assertEqual(
  normalizeUrl("https://example.com/page?utm_source=google&real=1", "ignoreTracking"),
  "https://example.com/page?real=1",
  "ignoreTracking strips utm_source but keeps real"
);

assertEqual(
  normalizeUrl("https://example.com/page?gclid=abc&fbclid=def&keep=yes", "ignoreTracking"),
  "https://example.com/page?keep=yes",
  "ignoreTracking strips gclid and fbclid"
);

assertEqual(
  normalizeUrl("https://example.com/", "exact"),
  "https://example.com",
  "trailing slash stripped"
);

/* ── isTrackingParam ── */
section("isTrackingParam");

assert(isTrackingParam("utm_source"), "utm_source is tracking");
assert(isTrackingParam("utm_campaign"), "utm_campaign is tracking");
assert(isTrackingParam("UTM_MEDIUM"), "UTM_MEDIUM (uppercase) is tracking");
assert(isTrackingParam("gclid"), "gclid is tracking");
assert(isTrackingParam("fbclid"), "fbclid is tracking");
assert(!isTrackingParam("page"), "page is not tracking");
assert(!isTrackingParam("q"), "q is not tracking");

/* ── isWebUrl ── */
section("isWebUrl");

assert(isWebUrl("https://example.com"), "https is web");
assert(isWebUrl("http://localhost"), "http is web");
assert(!isWebUrl("chrome://settings"), "chrome:// is not web");
assert(!isWebUrl(""), "empty is not web");
assert(!isWebUrl(null), "null is not web");

/* ── isSkippableUrl ── */
section("isSkippableUrl");

assert(isSkippableUrl("chrome://newtab"), "chrome:// is skippable");
assert(isSkippableUrl("chrome-extension://abc"), "chrome-extension:// is skippable");
assert(isSkippableUrl("about:blank"), "about: is skippable");
assert(!isSkippableUrl("https://example.com"), "https is not skippable");
assert(isSkippableUrl(null), "null is skippable");
assert(isSkippableUrl(""), "empty is skippable");

/* ── collapseHostname ── */
section("collapseHostname");

assertEqual(collapseHostname("example.com"), "example.com", "two-part unchanged");
assertEqual(collapseHostname("www.example.com"), "example.com", "www collapsed");
assertEqual(collapseHostname("sub.deep.example.com"), "example.com", "deep subdomain collapsed");
assertEqual(collapseHostname("bbc.co.uk"), "bbc.co.uk", "co.uk kept as 3 parts");
assertEqual(collapseHostname("www.bbc.co.uk"), "bbc.co.uk", "www.bbc.co.uk → bbc.co.uk");
assertEqual(collapseHostname("localhost"), "localhost", "localhost unchanged");
assertEqual(collapseHostname("192.168.1.1"), "192.168.1.1", "IP unchanged");
assertEqual(collapseHostname(""), "(unknown)", "empty → (unknown)");

/* ── getDomainFromUrl ── */
section("getDomainFromUrl");

assertEqual(
  getDomainFromUrl("https://www.example.com/page", { collapseSubdomains: true }),
  "example.com",
  "collapse www"
);
assertEqual(
  getDomainFromUrl("https://www.example.com/page", { collapseSubdomains: false }),
  "www.example.com",
  "no collapse keeps full hostname"
);
assertEqual(getDomainFromUrl(null), "(unknown)", "null → (unknown)");
assertEqual(getDomainFromUrl(""), "(unknown)", "empty → (unknown)");

/* ── buildDomainBuckets ── */
section("buildDomainBuckets");

const fakeTabs = [
  { url: "https://example.com/a", groupId: -1, lastAccessed: 100 },
  { url: "https://example.com/b", groupId: -1, lastAccessed: 200 },
  { url: "https://other.org/c", groupId: 1, lastAccessed: 50 }
];
const fakeGroups = new Map([[1, { id: 1, title: "Work", color: "blue" }]]);
const buckets = buildDomainBuckets(fakeTabs, fakeGroups, { collapseSubdomains: true });

assertEqual(buckets.length, 2, "2 domain buckets");
assertEqual(buckets[0].domain, "other.org", "oldest domain first");
assertEqual(buckets[0].tabs.length, 1, "other.org has 1 tab");
assertEqual(buckets[1].domain, "example.com", "example.com second");
assertEqual(buckets[1].tabs.length, 2, "example.com has 2 tabs");

/* ── clearElement ── */
section("clearElement");

const div = document.createElement("div");
div.appendChild(document.createElement("span"));
div.appendChild(document.createElement("span"));
assertEqual(div.childNodes.length, 2, "div has 2 children before clear");
clearElement(div);
assertEqual(div.childNodes.length, 0, "div has 0 children after clear");

/* ── fuzzyMatch ── */
section("fuzzyMatch");

assert(fuzzyMatch("exam", "example.com"), "substring match");
assert(fuzzyMatch("exm", "example.com"), "fuzzy match e-x-m");
assert(!fuzzyMatch("zzz", "example.com"), "no match");
assert(fuzzyMatch("", "anything"), "empty query always matches");
assert(!fuzzyMatch("test", ""), "empty text never matches");
assert(!fuzzyMatch("test", null), "null text never matches");

/* ── FEATURES registry ── */
section("FEATURES registry");

assert(Array.isArray(FEATURES), "FEATURES is an array");
assert(FEATURES.length === 16, "FEATURES has 16 entries");
assert(FEATURES.every((f) => f.id && f.name && f.settingsKey), "all features have id, name, settingsKey");
assert(FEATURES.every((f) => ["core", "power", "cutting-edge"].includes(f.tier)), "all features have valid tier");

/* ── getFeature ── */
section("getFeature");

const ks = getFeature("keyboardShortcuts");
assert(ks !== null, "found keyboardShortcuts");
assertEqual(ks.name, "Keyboard Shortcuts", "correct name");
assertEqual(getFeature("nonexistent"), null, "nonexistent returns null");

/* ── A11y smoke checks ── */
section("a11y smoke");

function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function hasAccessibleName(el, doc) {
  if (!el || !doc) return false;
  const ariaLabel = el.getAttribute("aria-label");
  if (hasText(ariaLabel)) return true;
  const labelledBy = el.getAttribute("aria-labelledby");
  if (hasText(labelledBy)) {
    const ids = labelledBy.split(/\s+/).filter(Boolean);
    for (const id of ids) {
      const ref = doc.getElementById(id);
      if (ref && hasText(ref.textContent)) return true;
    }
  }
  if (el.id) {
    const label = doc.querySelector(`label[for="${el.id}"]`);
    if (label && hasText(label.textContent)) return true;
  }
  const parentLabel = el.closest && el.closest("label");
  if (parentLabel && hasText(parentLabel.textContent)) return true;
  return false;
}

async function loadDoc(path) {
  try {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    return new DOMParser().parseFromString(html, "text/html");
  } catch (err) {
    skip(`a11y scan skipped for ${path}: ${err.message}`);
    return null;
  }
}

async function scanDoc(path) {
  const doc = await loadDoc(path);
  if (!doc) return;
  const inputs = [...doc.querySelectorAll("input, select, textarea")].filter((el) => {
    const type = (el.getAttribute("type") || "").toLowerCase();
    return type !== "hidden";
  });
  const unlabeledInputs = inputs.filter((el) => !hasAccessibleName(el, doc));
  assert(
    unlabeledInputs.length === 0,
    `${path}: inputs/selects labeled`
  );

  const buttons = [...doc.querySelectorAll("button")];
  const unlabeledButtons = buttons.filter((el) => {
    if (hasText(el.textContent)) return false;
    return !hasAccessibleName(el, doc);
  });
  assert(
    unlabeledButtons.length === 0,
    `${path}: buttons labeled`
  );
}

async function runA11yChecks() {
  await scanDoc("dashboard.html");
  await scanDoc("settings.html");
  await scanDoc("features.html");
  await scanDoc("analytics.html");
  await scanDoc("activity.html");
  await scanDoc("reading-queue.html");
  await scanDoc("popup.html");
  const tip = document.createElement("button");
  tip.setAttribute("data-tooltip", "Tooltip");
  ensureTooltipTitle(tip);
  assertEqual(tip.getAttribute("title"), "Tooltip", "ensureTooltipTitle adds title");
}

function finalize() {
  const total = passed + failed + skipped;
  summaryEl.textContent = `${passed}/${total} passed, ${failed} failed, ${skipped} skipped`;
  summaryEl.className = failed ? "summary fail" : "summary pass";
}

finalize();
runA11yChecks().then(finalize);
