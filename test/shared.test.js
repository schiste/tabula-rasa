"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../shared.js");

test("normalizeUrl: invalid / non-web input", () => {
  assert.equal(S.normalizeUrl(null), null);
  assert.equal(S.normalizeUrl(""), null);
  assert.equal(S.normalizeUrl("chrome://settings"), null);
  assert.equal(S.normalizeUrl("about:blank"), null);
  assert.equal(S.normalizeUrl("not a url"), null);
});

test("normalizeUrl: modes", () => {
  assert.equal(S.normalizeUrl("https://example.com/page", "exact"), "https://example.com/page");
  assert.equal(S.normalizeUrl("https://example.com/", "exact"), "https://example.com");
  assert.equal(S.normalizeUrl("https://example.com/page#section", "ignoreHash"), "https://example.com/page");
  assert.equal(S.normalizeUrl("https://example.com/page?a=1&b=2", "ignoreQuery"), "https://example.com/page");
  assert.equal(S.normalizeUrl("https://example.com/p?a=1#frag", "exact"), "https://example.com/p?a=1#frag");
});

test("normalizeUrl: ignoreTracking drops utm_* and click ids, keeps real params", () => {
  assert.equal(
    S.normalizeUrl("https://example.com/page?utm_source=g&utm_anything=1&real=1", "ignoreTracking"),
    "https://example.com/page?real=1"
  );
  assert.equal(
    S.normalizeUrl("https://example.com/page?gclid=a&fbclid=b&keep=yes", "ignoreTracking"),
    "https://example.com/page?keep=yes"
  );
});

test("normalizeUrl: ?ref= is kept", () => {
  assert.equal(
    S.normalizeUrl("https://gitlab.com/g/p?ref=main", "ignoreTracking"),
    "https://gitlab.com/g/p?ref=main"
  );
  assert.equal(S.isTrackingParam("ref"), false);
});

test("normalizeUrl: routing hashes are kept in ignoreTracking mode", () => {
  for (const u of [
    "https://mail.google.com/mail/u/0#inbox/FMfcgzQ",
    "https://app.example.com/app#/dashboard/1",
    "https://app.example.com/app#!/route"
  ]) {
    assert.equal(S.normalizeUrl(u, "ignoreTracking"), u);
  }
  assert.notEqual(
    S.normalizeUrl("https://mail.google.com/mail/#inbox/a", "ignoreTracking"),
    S.normalizeUrl("https://mail.google.com/mail/#inbox/b", "ignoreTracking")
  );
});

test("normalizeUrl: plain anchors are dropped in ignoreTracking mode", () => {
  assert.equal(S.normalizeUrl("https://example.com/page#section-2", "ignoreTracking"), "https://example.com/page");
  assert.equal(S.normalizeUrl("https://example.com/page#", "ignoreTracking"), "https://example.com/page");
});

test("isTrackingParam", () => {
  for (const k of ["utm_source", "UTM_MEDIUM", "gclid", "fbclid", "yclid", "mc_cid"]) {
    assert.ok(S.isTrackingParam(k), k);
  }
  for (const k of ["page", "q", "ref"]) assert.ok(!S.isTrackingParam(k), k);
});

test("isWebUrl / isSkippableUrl", () => {
  assert.ok(S.isWebUrl("https://example.com"));
  assert.ok(S.isWebUrl("http://localhost:3000"));
  assert.ok(!S.isWebUrl("chrome://settings"));
  assert.ok(!S.isWebUrl(""));
  assert.ok(!S.isWebUrl(null));
  assert.ok(S.isSkippableUrl("chrome://newtab"));
  assert.ok(S.isSkippableUrl("chrome://extensions"));
  assert.ok(S.isSkippableUrl("chrome-extension://abc/page.html"));
  assert.ok(S.isSkippableUrl("about:blank"));
  assert.ok(S.isSkippableUrl(null));
  assert.ok(S.isSkippableUrl(""));
  assert.ok(!S.isSkippableUrl("https://example.com"));
});

test("collapseHostname", () => {
  assert.equal(S.collapseHostname("example.com"), "example.com");
  assert.equal(S.collapseHostname("www.example.com"), "example.com");
  assert.equal(S.collapseHostname("sub.deep.example.com"), "example.com");
  assert.equal(S.collapseHostname("bbc.co.uk"), "bbc.co.uk");
  assert.equal(S.collapseHostname("www.bbc.co.uk"), "bbc.co.uk");
  assert.equal(S.collapseHostname("localhost"), "localhost");
  assert.equal(S.collapseHostname("192.168.1.1"), "192.168.1.1");
  assert.equal(S.collapseHostname("[::1]"), "[::1]");
  assert.equal(S.collapseHostname("localhost:3000"), "localhost:3000");
  assert.equal(S.collapseHostname(""), "(unknown)");
});

test("getDomainFromUrl / getHostname", () => {
  assert.equal(S.getDomainFromUrl("https://www.example.com/p"), "example.com");
  assert.equal(S.getDomainFromUrl("https://www.example.com/p", { collapseSubdomains: false }), "www.example.com");
  assert.equal(S.getDomainFromUrl("http://[::1]:8080/x"), "[::1]");
  assert.equal(S.getDomainFromUrl("http://localhost:3000/x"), "localhost");
  assert.equal(S.getDomainFromUrl(null), "(unknown)");
  assert.equal(S.getDomainFromUrl(""), "(unknown)");
  assert.equal(S.getHostname("https://WWW.Example.com/x"), "www.example.com");
  assert.equal(S.getHostname("garbage"), "");
});

test("buildDomainBuckets: groups by domain, oldest first", () => {
  const tabs = [
    { url: "https://example.com/a", groupId: -1, lastAccessed: 100 },
    { url: "https://example.com/b", groupId: -1, lastAccessed: 200 },
    { url: "https://other.org/c", groupId: 1, lastAccessed: 50 }
  ];
  const groups = new Map([[1, { id: 1, title: "Work", color: "blue" }]]);
  const buckets = S.buildDomainBuckets(tabs, groups, { collapseSubdomains: true });
  assert.equal(buckets.length, 2);
  assert.equal(buckets[0].domain, "other.org");
  assert.equal(buckets[0].tabs.length, 1);
  assert.equal(buckets[1].domain, "example.com");
  assert.equal(buckets[1].tabs.length, 2);
});

test("buildGroupBuckets / sortTabsByLastAccessed return arrays", () => {
  const tabs = [
    { url: "https://a.com", groupId: 1, lastAccessed: 5 },
    { url: "https://b.com", groupId: -1, lastAccessed: 9 }
  ];
  const groups = new Map([[1, { id: 1, title: "G", color: "red" }]]);
  assert.ok(Array.isArray(S.buildGroupBuckets(tabs, groups)));
  const sorted = S.sortTabsByLastAccessed(tabs.slice());
  assert.equal(sorted.length, 2);
});

test("fuzzyMatch", () => {
  assert.ok(S.fuzzyMatch("exam", "example.com"));
  assert.ok(S.fuzzyMatch("exm", "example.com"));
  assert.ok(!S.fuzzyMatch("zzz", "example.com"));
  assert.ok(!S.fuzzyMatch("", "anything"));
  assert.ok(!S.fuzzyMatch("test", ""));
  assert.ok(!S.fuzzyMatch("test", null));
});

test("normalizeUrl: text-fragment directive containing a slash is ignored", () => {
  assert.equal(S.normalizeUrl("https://a.com/p#:~:text=a/b", "ignoreTracking"), "https://a.com/p");
  assert.equal(S.normalizeUrl("https://a.com/p#:~:text=a/b", "ignoreQuery"), "https://a.com/p");
  assert.equal(S.normalizeUrl("https://a.com/p#/route:~:text=x", "ignoreTracking"), "https://a.com/p#/route");
});

test("normalizeUrl: routing hash kept, plain anchor dropped in ignoreTracking", () => {
  assert.equal(S.normalizeUrl("https://a.com/p#/route", "ignoreTracking"), "https://a.com/p#/route");
  assert.equal(S.normalizeUrl("https://a.com/p#section", "ignoreTracking"), "https://a.com/p");
});

test("normalizeUrl: exact keeps the hash", () => {
  assert.equal(S.normalizeUrl("https://a.com/p#section", "exact"), "https://a.com/p#section");
});
