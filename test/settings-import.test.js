"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadClassicScript } = require("./helpers.js");

const { sanitizeImportSnapshot: rawSanitize } = loadClassicScript(
  "settings.js", ["sanitizeImportSnapshot"], { chrome: undefined }
);

// The vm context has its own Array/Object prototypes; round-trip through JSON
// so deepEqual compares plain same-realm values.
const sanitizeImportSnapshot = (o) => JSON.parse(JSON.stringify(rawSanitize(o)));

test("window profiles array is kept", () => {
  const profiles = [{ id: "1", name: "w", windows: [{ tabs: [{ url: "https://a.com" }] }] }];
  const { snapshot, rejected } = sanitizeImportSnapshot({ tabulaWindowProfiles: profiles });
  assert.deepEqual(snapshot.tabulaWindowProfiles, profiles);
  assert.equal(rejected.keys.length, 0);
});

test("session with a chrome: tab is kept intact", () => {
  const sessions = [{ id: "s", tabs: [{ url: "chrome://newtab" }, { url: "https://a.com" }] }];
  const { snapshot, rejected } = sanitizeImportSnapshot({ tabOrganizerSessions: sessions });
  assert.equal(snapshot.tabOrganizerSessions[0].tabs.length, 2);
  assert.equal(rejected.entries, 0);
});

test("session with a javascript: tab keeps the other tabs", () => {
  const sessions = [{ id: "s", tabs: [{ url: "javascript:alert(1)" }, { url: "https://a.com", favIconUrl: "data:image/png;base64,xx" }] }];
  const { snapshot, rejected } = sanitizeImportSnapshot({ tabOrganizerSessions: sessions });
  assert.equal(snapshot.tabOrganizerSessions.length, 1);
  assert.deepEqual(snapshot.tabOrganizerSessions[0].tabs.map((t) => t.url), ["https://a.com"]);
  assert.equal(rejected.entries, 1);
});

test("session whose tabs are all dangerous is dropped", () => {
  const { snapshot, rejected } = sanitizeImportSnapshot({ tabOrganizerSessions: [{ id: "s", tabs: [{ url: "file:///etc/passwd" }] }] });
  assert.equal(snapshot.tabOrganizerSessions.length, 0);
  assert.ok(rejected.entries >= 1);
});

test("data: reading-queue item is dropped, http one kept", () => {
  const q = [{ url: "data:text/html,x" }, { url: "https://a.com" }];
  const { snapshot, rejected } = sanitizeImportSnapshot({ tabulaReadingQueue: q });
  assert.deepEqual(snapshot.tabulaReadingQueue, [{ url: "https://a.com" }]);
  assert.equal(rejected.entries, 1);
});

test("unknown key dropped; internal key ignored silently", () => {
  const { snapshot, rejected } = sanitizeImportSnapshot({ bogus: 1, tabulaTabCache: {}, tabulaHeatmap: {}, theme: "dark" });
  assert.deepEqual(rejected.keys, ["bogus"]);
  assert.deepEqual(Object.keys(snapshot), ["theme"]);
});

test("wrong-typed setting dropped", () => {
  const { snapshot, rejected } = sanitizeImportSnapshot({ minTabs: "3", theme: "dark" });
  assert.deepEqual(rejected.keys, ["minTabs"]);
  assert.equal(snapshot.theme, "dark");
});

test("input is not mutated", () => {
  const input = { tabOrganizerSessions: [{ id: "s", tabs: [{ url: "javascript:x" }, { url: "https://a.com" }] }] };
  const before = JSON.stringify(input);
  sanitizeImportSnapshot(input);
  assert.equal(JSON.stringify(input), before);
});

// --- Regression tests for the import-sanitizer security review ---

test("container's own URL field is checked, not just its children", () => {
  const sessions = [{ id: "s", url: "javascript:alert(1)", tabs: [{ url: "https://a.com" }] }];
  const { snapshot } = sanitizeImportSnapshot({ tabOrganizerSessions: sessions });
  assert.equal(snapshot.tabOrganizerSessions.length, 0);
});

test("container with an empty child array still has its own fields checked", () => {
  const snoozes = [{ id: "z", url: "data:text/html,<h1>x</h1>", tabs: [] }];
  const { snapshot } = sanitizeImportSnapshot({ tabulaSnoozes: snoozes });
  assert.equal(snapshot.tabulaSnoozes.length, 0);
});

test("custom protocol handlers are rejected (allowlist, not denylist)", () => {
  for (const url of ["ms-msdt:/id PCWDiagnostic", "steam://run/1", "intent://x#Intent;end", "vbscript:x", "blob:https://a.com/1"]) {
    const { snapshot } = sanitizeImportSnapshot({ tabulaReadingQueue: [{ id: "r", url }] });
    assert.equal(snapshot.tabulaReadingQueue.length, 0, url);
  }
});

test("scheme obfuscation with control characters is rejected", () => {
  const { snapshot } = sanitizeImportSnapshot({ tabulaReadingQueue: [{ id: "r", url: "java\tscript:alert(1)" }] });
  assert.equal(snapshot.tabulaReadingQueue.length, 0);
});

test("window profiles: dangerous tabs nested in windows[].tabs are pruned", () => {
  const profiles = [{ id: "p", windows: [{ tabs: [{ url: "file:///etc/passwd" }, { url: "https://ok.com" }] }] }];
  const { snapshot, rejected } = sanitizeImportSnapshot({ tabulaWindowProfiles: profiles });
  assert.deepEqual(snapshot.tabulaWindowProfiles[0].windows[0].tabs.map((t) => t.url), ["https://ok.com"]);
  assert.equal(rejected.entries, 1);
});

test("non-navigational *Url fields are stripped, not trusted", () => {
  const sessions = [{ id: "s", tabs: [{ url: "https://a.com", favIconUrl: "javascript:alert(1)" }] }];
  const { snapshot } = sanitizeImportSnapshot({ tabOrganizerSessions: sessions });
  assert.equal(snapshot.tabOrganizerSessions[0].tabs[0].url, "https://a.com");
  assert.equal("favIconUrl" in snapshot.tabOrganizerSessions[0].tabs[0], false);
});

test("excessive nesting fails closed", () => {
  let deep = { url: "javascript:alert(1)" };
  for (let i = 0; i < 20; i++) deep = { child: deep };
  const { snapshot } = sanitizeImportSnapshot({ tabOrganizerSessions: [{ id: "s", tabs: [{ url: "https://a.com" }], meta: deep }] });
  assert.equal(snapshot.tabOrganizerSessions.length, 0);
});

test("browser-internal pages with side effects and other extensions are rejected", () => {
  for (const url of ["chrome://restart", "chrome://quit/", "chrome://settings/reset", "about:config", "edge://settings", "chrome-extension://abcdefghijklmnopabcdefghijklmnop/options.html"]) {
    const { snapshot } = sanitizeImportSnapshot({ tabulaReadingQueue: [{ id: "r", url }] });
    assert.equal(snapshot.tabulaReadingQueue.length, 0, url);
  }
});

test("exact safe browser pages are kept (case-insensitive)", () => {
  for (const url of ["chrome://newtab/", "CHROME://NEWTAB", "about:blank"]) {
    const { snapshot } = sanitizeImportSnapshot({ tabOrganizerSessions: [{ id: "s", tabs: [{ url }] }] });
    assert.equal(snapshot.tabOrganizerSessions.length, 1, url);
  }
});

test("this extension's own pages are kept, but only its own origin", () => {
  const own = "chrome-extension://ownextensionidownextensionidabcd/";
  const { sanitizeImportSnapshot: rawOwn } = loadClassicScript(
    "settings.js", ["sanitizeImportSnapshot"], { chrome: { runtime: { getURL: (p) => own + p } } }
  );
  const run = (o) => JSON.parse(JSON.stringify(rawOwn(o)));
  const { snapshot } = run({ tabOrganizerSessions: [{ id: "s", tabs: [{ url: own + "dashboard.html" }, { url: "chrome-extension://otherextensionidotherextension/x.html" }] }] });
  assert.deepEqual(snapshot.tabOrganizerSessions[0].tabs.map((t) => t.url), [own + "dashboard.html"]);
});
