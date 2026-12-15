const test = require("node:test");
const assert = require("node:assert/strict");

const { checkTag } = require("../scripts/check-release-version.js");
const { compareVersions, validateBump, setVersionInText } = require("../scripts/bump-version.js");
const { isExcluded, validateFileList } = require("../scripts/build-zip.js");
const { classifyState, extractState, redact } = require("../scripts/cws-upload.js");

test("checkTag accepts a matching tag", () => {
  assert.deepEqual(checkTag("v0.3.0", "0.3.0", "0.3.0"), []);
  assert.deepEqual(checkTag("v0.3.0", "0.3.0", null), []);
});

test("checkTag rejects a mismatched tag", () => {
  assert.equal(checkTag("v0.4.0", "0.3.0", "0.3.0").length, 1);
});

test("checkTag rejects a tag without the v prefix", () => {
  assert.equal(checkTag("0.3.0", "0.3.0", "0.3.0").length, 1);
});

test("checkTag rejects a package.json mismatch and a missing tag", () => {
  assert.equal(checkTag("v0.3.0", "0.3.0", "0.2.0").length, 1);
  assert.equal(checkTag("", "0.3.0", "0.3.0").length, 1);
});

test("compareVersions compares numerically", () => {
  assert.ok(compareVersions("0.10.0", "0.9.0") > 0);
  assert.ok(compareVersions("1.0.0", "0.99.99") > 0);
  assert.equal(compareVersions("1.2.3", "1.2.3"), 0);
  assert.ok(compareVersions("0.2.0", "0.2.1") < 0);
});

test("validateBump enforces format and increase", () => {
  assert.equal(validateBump("0.3.0", "0.2.0"), null);
  assert.ok(validateBump("0.2.0", "0.2.0"));
  assert.ok(validateBump("0.1.0", "0.2.0"));
  assert.ok(validateBump("1.0", "0.2.0"));
  assert.ok(validateBump("v1.0.0", "0.2.0"));
  assert.ok(validateBump(undefined, "0.2.0"));
});

test("setVersionInText preserves formatting", () => {
  const src = '{\n  "name": "x",\n  "version": "0.2.0",\n  "a": 1\n}\n';
  assert.equal(setVersionInText(src, "0.3.0"), src.replace("0.2.0", "0.3.0"));
});

test("build-zip excludes dev files and keeps shipped ones", () => {
  for (const f of ["tests.js", "tests.html", "scripts/x.js", "test/a.test.js", "docs/FEATURES.md", "README.md", "package.json", ".github/workflows/ci.yml"]) {
    assert.ok(isExcluded(f), f);
  }
  for (const f of ["manifest.json", "background.js", "icons/icon-16.png", "_locales/en/messages.json"]) {
    assert.ok(!isExcluded(f), f);
  }
});

test("validateFileList flags missing manifest references", () => {
  const manifest = { default_locale: "en", background: { service_worker: "background.js" } };
  assert.deepEqual(validateFileList(["manifest.json", "background.js", "_locales/en/messages.json"], manifest), []);
  assert.ok(validateFileList(["manifest.json"], manifest).length >= 2);
});

test("cws-upload state handling and redaction", () => {
  assert.equal(classifyState("IN_PROGRESS"), "progress");
  assert.equal(classifyState("UPLOAD_IN_PROGRESS"), "progress");
  assert.equal(classifyState("SUCCEEDED"), "success");
  assert.equal(classifyState("FAILED"), "failure");
  assert.equal(classifyState("WEIRD"), "unknown");
  assert.equal(extractState({ a: { uploadState: "SUCCEEDED" } }), "SUCCEEDED");
  assert.equal(redact("Bearer abc.def and tok123", "tok123"), "Bearer [REDACTED] and [REDACTED]");
});
