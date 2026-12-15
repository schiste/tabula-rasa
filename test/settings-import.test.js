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
