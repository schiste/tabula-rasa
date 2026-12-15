"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../hibernate-policy.js");

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);
const oneHourAgo = NOW - 3600 * 1000;
const oneWeekAgo = NOW - 7 * 24 * 3600 * 1000;
const fiveMinAgo = NOW - 5 * 60 * 1000;
const opts = { ageWeight: 15, now: NOW };

test("hibernationScore: flagged tabs score exactly 100 lower than idle", () => {
  const idle = H.hibernationScore({ url: "https://example.com", lastAccessed: oneWeekAgo }, opts);
  for (const flag of ["active", "pinned", "audible", "discarded"]) {
    const t = { url: "https://example.com", lastAccessed: oneWeekAgo, [flag]: true };
    assert.equal(H.hibernationScore(t, opts), idle - 100, flag);
  }
});

test("hibernationScore: age and ageWeight", () => {
  const fresh = { url: "https://example.com", lastAccessed: oneHourAgo };
  const old = { url: "https://example.com", lastAccessed: oneWeekAgo };
  assert.ok(H.hibernationScore(old, opts) > H.hibernationScore(fresh, opts));
  const x = { url: "https://x.com", lastAccessed: oneWeekAgo };
  assert.ok(H.hibernationScore(x, { ageWeight: 30, now: NOW }) > H.hibernationScore(x, { ageWeight: 5, now: NOW }));
  const young = H.hibernationScore({ url: "https://x.com", lastAccessed: fiveMinAgo }, opts);
  assert.ok(young >= 0 && young < 10);
});

test("hibernationScore: domain weights", () => {
  const tab = { url: "https://github.com/foo", lastAccessed: oneHourAgo };
  const base = H.hibernationScore(tab, opts);
  assert.equal(H.hibernationScore(tab, { ...opts, domainWeights: { "github.com": -50 } }) - base, -50);
  assert.equal(H.hibernationScore(tab, { ...opts, domainWeights: { "github.com": 30 } }) - base, 30);
  const sub = { url: "https://gist.github.com/foo", lastAccessed: oneHourAgo };
  const subBase = H.hibernationScore(sub, opts);
  assert.equal(H.hibernationScore(sub, { ...opts, domainWeights: { "github.com": -50 } }) - subBase, -50);
  assert.equal(
    H.hibernationScore(sub, { ...opts, domainWeights: { "github.com": -50, "gist.github.com": -10 } }) - subBase,
    -10
  );
});

test("lookupDomainWeight", () => {
  assert.equal(H.lookupDomainWeight({ url: "https://example.com" }, { "example.com": -25 }), -25);
  assert.equal(H.lookupDomainWeight({ url: "chrome://settings" }, { settings: -25 }), 0);
  assert.equal(H.lookupDomainWeight({ url: "" }, { "x.com": 5 }), 0);
  assert.equal(H.lookupDomainWeight({ url: "https://a.b.example.com" }, { "example.com": -50 }), -50);
  assert.equal(H.lookupDomainWeight({ url: "https://standalone.com" }, {}), 0);
  assert.equal(H.lookupDomainWeight({ url: "https://anything.com" }, { com: -100 }), 0);
});

test("determinePressureLevel", () => {
  assert.equal(H.determinePressureLevel(0.5), "low");
  assert.equal(H.determinePressureLevel(0.65), "medium");
  assert.equal(H.determinePressureLevel(0.8), "high");
  assert.equal(H.determinePressureLevel(0.95), "critical");
  assert.equal(H.determinePressureLevel(0.5, { medium: 40, high: 70, critical: 90 }), "medium");
});

test("computeDiscardCount", () => {
  const cases = [
    ["low", 100, 0], ["medium", 5, 2], ["high", 5, 5], ["critical", 5, 10],
    ["medium", 100, 5], ["high", 100, 10], ["critical", 100, 20],
    ["medium", 1000, 10], ["high", 1000, 25], ["critical", 1000, 50]
  ];
  for (const [level, n, want] of cases) {
    assert.equal(H.computeDiscardCount(level, n), want, `${level}/${n}`);
  }
  assert.equal(H.computeDiscardCount("high", 100, { adaptivePercent: 20 }), 20);
});

test("selectDiscardSet", () => {
  const cands = [
    { id: 1, windowId: 10 }, { id: 2, windowId: 10 }, { id: 3, windowId: 10 }, { id: 4, windowId: 20 }
  ];
  const score = (t) => t.id;
  const ids = (r) => r.map((p) => p.tab.id);
  assert.deepEqual(ids(H.selectDiscardSet(cands, 3, score, { stratify: true })).sort(), [2, 3, 4]);
  assert.deepEqual(ids(H.selectDiscardSet(cands, 3, score, { stratify: false })), [4, 3, 2]);
  assert.equal(H.selectDiscardSet(cands, 0, () => 1).length, 0);
  assert.equal(H.selectDiscardSet([], 5, () => 1).length, 0);
  const one = [{ id: 1, windowId: 10 }, { id: 5, windowId: 10 }, { id: 3, windowId: 10 }];
  assert.deepEqual(ids(H.selectDiscardSet(one, 2, score, { stratify: true })), [5, 3]);
});
