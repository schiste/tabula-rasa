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

assertEqual(
  normalizeUrl("https://mail.google.com/mail/u/0/#inbox/FMfcgzQ", "ignoreTracking"),
  "https://mail.google.com/mail/u/0/#inbox/FMfcgzQ",
  "ignoreTracking keeps routing-style hash"
);
assertEqual(
  normalizeUrl("https://example.com/page#section-2", "ignoreTracking"),
  "https://example.com/page",
  "ignoreTracking drops plain anchor"
);
assertEqual(
  normalizeUrl("https://gitlab.com/x?ref=main", "ignoreTracking"),
  "https://gitlab.com/x?ref=main",
  "ref param is not tracking"
);

/* ── isTrackingParam ── */
section("isTrackingParam");

assert(isTrackingParam("utm_source"), "utm_source is tracking");
assert(isTrackingParam("utm_campaign"), "utm_campaign is tracking");
assert(isTrackingParam("UTM_MEDIUM"), "UTM_MEDIUM (uppercase) is tracking");
assert(isTrackingParam("gclid"), "gclid is tracking");
assert(isTrackingParam("fbclid"), "fbclid is tracking");
assert(!isTrackingParam("page"), "page is not tracking");
assert(!isTrackingParam("ref"), "ref is not tracking");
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
assert(FEATURES.length > 0, "FEATURES is non-empty");
assert(FEATURES.every((f) => f.id && f.name && f.settingsKey), "all features have id, name, settingsKey");
assert(FEATURES.every((f) => ["core", "power", "cutting-edge"].includes(f.tier)), "all features have valid tier");

/* ── getFeature ── */
section("getFeature");

const ks = getFeature("keyboardShortcuts");
assert(ks !== null, "found keyboardShortcuts");
assertEqual(ks.name, "Keyboard Shortcuts", "correct name");
assertEqual(getFeature("nonexistent"), null, "nonexistent returns null");

/* ── Hibernation policy ─── */
section("hibernation policy");

(function hibernationTests() {
  // Stable epoch reference so age-based scores are deterministic.
  const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);
  const oneHourAgo = NOW - 3600 * 1000;
  const oneWeekAgo = NOW - 7 * 24 * 3600 * 1000;
  const fiveMinAgo = NOW - 5 * 60 * 1000;

  // --- hibernationScore -----------------------------------------------------

  // The -100 penalty doesn't dominate every age — ancient active tabs can
  // still net positive — but the candidate filter in `hibernationCheck`
  // excludes active/pinned/audible/discarded tabs upstream. The score's
  // contract is "100 lower than the equivalent idle tab", so an active
  // tab that does slip into a scored set ranks below the otherwise-
  // identical idle one.
  const idleWeek = hibernationScore(
    { url: "https://example.com", lastAccessed: oneWeekAgo },
    { ageWeight: 15, now: NOW }
  );
  for (const flag of ["active", "pinned", "audible", "discarded"]) {
    const t = { url: "https://example.com", lastAccessed: oneWeekAgo, [flag]: true };
    const flaggedScore = hibernationScore(t, { ageWeight: 15, now: NOW });
    assertEqual(flaggedScore, idleWeek - 100,
      "hibernationScore: " + flag + " tab is exactly 100 lower than idle equivalent");
  }

  const fresh = { url: "https://example.com", lastAccessed: oneHourAgo };
  const old = { url: "https://example.com", lastAccessed: oneWeekAgo };
  assert(
    hibernationScore(old, { ageWeight: 15, now: NOW }) >
      hibernationScore(fresh, { ageWeight: 15, now: NOW }),
    "hibernationScore: older tab outranks newer tab"
  );

  const tabAt = { url: "https://github.com/foo", lastAccessed: oneHourAgo };
  const baseline = hibernationScore(tabAt, { ageWeight: 15, now: NOW });
  const withNeg = hibernationScore(tabAt, { ageWeight: 15, now: NOW, domainWeights: { "github.com": -50 } });
  assertEqual(withNeg - baseline, -50, "hibernationScore: negative domain weight subtracts");
  const withPos = hibernationScore(tabAt, { ageWeight: 15, now: NOW, domainWeights: { "github.com": 30 } });
  assertEqual(withPos - baseline, 30, "hibernationScore: positive domain weight adds");

  const subdomainTab = { url: "https://gist.github.com/foo", lastAccessed: oneHourAgo };
  const subBaseline = hibernationScore(subdomainTab, { ageWeight: 15, now: NOW });
  const subScore = hibernationScore(subdomainTab, {
    ageWeight: 15, now: NOW, domainWeights: { "github.com": -50 }
  });
  assertEqual(subScore - subBaseline, -50, "hibernationScore: subdomain inherits parent-domain weight");
  const exactScore = hibernationScore(subdomainTab, {
    ageWeight: 15, now: NOW,
    domainWeights: { "github.com": -50, "gist.github.com": -10 }
  });
  assertEqual(exactScore - subBaseline, -10, "hibernationScore: exact host preferred over parent fallback");

  const lowW = hibernationScore({ url: "https://x.com", lastAccessed: oneWeekAgo }, { ageWeight: 5, now: NOW });
  const highW = hibernationScore({ url: "https://x.com", lastAccessed: oneWeekAgo }, { ageWeight: 30, now: NOW });
  assert(highW > lowW, "hibernationScore: higher ageWeight → higher score for same age");

  const youngScore = hibernationScore({ url: "https://x.com", lastAccessed: fiveMinAgo }, { ageWeight: 15, now: NOW });
  assert(youngScore >= 0 && youngScore < 10, "hibernationScore: 5-min-old tab scores low but non-negative");

  // --- lookupDomainWeight ---------------------------------------------------

  assertEqual(lookupDomainWeight({ url: "https://example.com" }, { "example.com": -25 }), -25,
    "lookupDomainWeight: exact match");
  assertEqual(lookupDomainWeight({ url: "chrome://settings" }, { "settings": -25 }), 0,
    "lookupDomainWeight: chrome:// returns 0");
  assertEqual(lookupDomainWeight({ url: "" }, { "x.com": 5 }), 0,
    "lookupDomainWeight: empty URL returns 0");
  assertEqual(lookupDomainWeight({ url: "https://a.b.example.com" }, { "example.com": -50 }), -50,
    "lookupDomainWeight: deep subdomain inherits");
  assertEqual(lookupDomainWeight({ url: "https://standalone.com" }, {}), 0,
    "lookupDomainWeight: empty weights returns 0");
  // TLD-alone is intentionally not honoured (avoids `com: -50` matching everything).
  assertEqual(lookupDomainWeight({ url: "https://anything.com" }, { "com": -100 }), 0,
    "lookupDomainWeight: TLD-alone weight does NOT match");

  // --- determinePressureLevel -----------------------------------------------

  assertEqual(determinePressureLevel(0.5), "low", "pressure level: 50% used → low");
  assertEqual(determinePressureLevel(0.65), "medium", "pressure level: 65% → medium (60 default)");
  assertEqual(determinePressureLevel(0.8), "high", "pressure level: 80% → high (75 default)");
  assertEqual(determinePressureLevel(0.95), "critical", "pressure level: 95% → critical (90 default)");
  assertEqual(
    determinePressureLevel(0.5, { medium: 40, high: 70, critical: 90 }),
    "medium",
    "pressure level: 50% with medium=40 → medium"
  );

  // --- computeDiscardCount --------------------------------------------------

  assertEqual(computeDiscardCount("low", 100), 0, "discardCount: low pressure → 0");
  assertEqual(computeDiscardCount("medium", 5), 2, "discardCount: medium + 5 candidates → baseline 2");
  assertEqual(computeDiscardCount("high", 5), 5, "discardCount: high + 5 candidates → baseline 5");
  assertEqual(computeDiscardCount("critical", 5), 10, "discardCount: critical + 5 candidates → baseline 10");
  assertEqual(computeDiscardCount("medium", 100), 5, "discardCount: medium + 100 → ceil(100×10%×0.5)=5");
  assertEqual(computeDiscardCount("high", 100), 10, "discardCount: high + 100 → 100×10%×1=10");
  assertEqual(computeDiscardCount("critical", 100), 20, "discardCount: critical + 100 → 100×10%×2=20");
  assertEqual(computeDiscardCount("medium", 1000), 10, "discardCount: medium cap = 10");
  assertEqual(computeDiscardCount("high", 1000), 25, "discardCount: high cap = 25");
  assertEqual(computeDiscardCount("critical", 1000), 50, "discardCount: critical cap = 50");
  assertEqual(computeDiscardCount("high", 100, { adaptivePercent: 20 }), 20,
    "discardCount: 20% adaptive at high + 100 candidates");

  // --- selectDiscardSet -----------------------------------------------------

  // Stratified picking: round-robin across windows; within a window
  // higher score goes first.
  const candA = [
    { id: 1, windowId: 10 }, { id: 2, windowId: 10 }, { id: 3, windowId: 10 },
    { id: 4, windowId: 20 }
  ];
  const stratPicked = selectDiscardSet(candA, 3, function (t) { return t.id; }, { stratify: true });
  const stratIds = stratPicked.map(function (p) { return p.tab.id; }).sort();
  assertEqual(JSON.stringify(stratIds), "[2,3,4]",
    "selectDiscardSet stratified: round-robin across windows");

  const flatPicked = selectDiscardSet(candA, 3, function (t) { return t.id; }, { stratify: false });
  assertEqual(JSON.stringify(flatPicked.map(function (p) { return p.tab.id; })), "[4,3,2]",
    "selectDiscardSet flat: global score order");

  assertEqual(selectDiscardSet(candA, 0, function () { return 1; }).length, 0,
    "selectDiscardSet: count=0 → empty");
  assertEqual(selectDiscardSet([], 5, function () { return 1; }).length, 0,
    "selectDiscardSet: no candidates → empty");

  const oneWindow = [
    { id: 1, windowId: 10 }, { id: 5, windowId: 10 }, { id: 3, windowId: 10 }
  ];
  const onePick = selectDiscardSet(oneWindow, 2, function (t) { return t.id; }, { stratify: true });
  assertEqual(JSON.stringify(onePick.map(function (p) { return p.tab.id; })), "[5,3]",
    "selectDiscardSet: stratified with 1 window picks top scorers");

  // --- tab-annotations ------------------------------------------------------
  // URL canonicalisation: host folds, hash drops, but path case is preserved
  // and root "/" stays. Subpath trailing slash is the one we strip — servers
  // that 301 between "/foo" and "/foo/" should produce one annotation key.
  assertEqual(normaliseAnnotationKey("https://Example.COM/Foo/#anchor"),
    "https://example.com/Foo",
    "normaliseAnnotationKey: host lowercased, hash dropped, path case kept, trailing / stripped");
  assertEqual(normaliseAnnotationKey("https://example.com/"),
    "https://example.com/",
    "normaliseAnnotationKey: root trailing slash kept");
  assertEqual(normaliseAnnotationKey(""), "",
    "normaliseAnnotationKey: empty input → empty key");
  assertEqual(normaliseAnnotationKey("not a url"), "",
    "normaliseAnnotationKey: unparseable → empty key");

  // Tag list sanitisation: dedupe (case-insensitive), trim, collapse spaces.
  const tagged = setTagsFor("https://github.com/x", ["Work", "  WORK ", "todo"], {});
  assertEqual(JSON.stringify(tagged["https://github.com/x"]), "[\"todo\",\"work\"]",
    "setTagsFor: dedupe + lowercase + sort");
  // Empty tag list deletes the key (we don't accumulate empty arrays).
  const cleared = setTagsFor("https://github.com/x", [], tagged);
  assert(!("https://github.com/x" in cleared), "setTagsFor: empty list deletes entry");

  // Notes: trim, empty deletes, 4 KB cap.
  const noted = setNoteFor("https://x.com/", "  hi  ", {});
  assertEqual(noted["https://x.com/"], "hi", "setNoteFor: trims whitespace");
  const big = setNoteFor("https://x.com/", "z".repeat(8000), {});
  assertEqual(big["https://x.com/"].length, 4096, "setNoteFor: caps at 4096 chars");

  // Tag index: sorted by descending count, then alphabetical.
  const idx = buildTagIndex({ a: ["x", "y"], b: ["x"], c: ["z"] });
  assertEqual(idx[0].tag, "x", "buildTagIndex: most-used tag first");
  assertEqual(idx[0].count, 2, "buildTagIndex: count is correct");

  // Filter: empty filter matches everything (cheap short-circuit).
  assertEqual(tabMatchesTagFilter("https://github.com/x", tagged, []), true,
    "tabMatchesTagFilter: empty filter matches all");
  assertEqual(tabMatchesTagFilter("https://github.com/x", tagged, ["work"]), true,
    "tabMatchesTagFilter: tag match");
  assertEqual(tabMatchesTagFilter("https://github.com/x", tagged, ["other"]), false,
    "tabMatchesTagFilter: tag mismatch");
})();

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
