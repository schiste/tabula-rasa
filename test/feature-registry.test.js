"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadClassicScript } = require("./helpers.js");

const { FEATURE_REGISTRY, SETTINGS_DOCS } = loadClassicScript(
  "feature-registry.js", ["FEATURE_REGISTRY", "SETTINGS_DOCS"]
);
const { SETTINGS_DEFAULTS } = loadClassicScript(
  "settings.js", ["SETTINGS_DEFAULTS"], { chrome: undefined }
);

test("every feature has id, name, description", () => {
  assert.ok(FEATURE_REGISTRY.length > 0);
  for (const f of FEATURE_REGISTRY) {
    assert.ok(f.id, "id");
    assert.ok(f.name, `name for ${f.id}`);
    assert.ok(f.description, `description for ${f.id}`);
  }
});

test("feature ids are unique", () => {
  const ids = FEATURE_REGISTRY.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("SETTINGS_DOCS keys are unique and exist in SETTINGS_DEFAULTS", () => {
  const keys = SETTINGS_DOCS.map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length, "duplicate SETTINGS_DOCS keys");
  const missing = keys.filter((k) => !(k in SETTINGS_DEFAULTS));
  assert.deepEqual([...missing], []);
});
