"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../tab-annotations.js");

test("normaliseAnnotationKey", () => {
  assert.equal(A.normaliseAnnotationKey("https://Example.COM/Foo/#anchor"), "https://example.com/Foo");
  assert.equal(A.normaliseAnnotationKey("https://example.com/"), "https://example.com/");
  assert.equal(A.normaliseAnnotationKey(""), "");
  assert.equal(A.normaliseAnnotationKey("not a url"), "");
  assert.equal(A.normaliseAnnotationKey(null), "");
});

test("sanitiseTag / sanitiseTagList", () => {
  assert.equal(A.sanitiseTag("  Hello   World "), "hello world");
  assert.equal(A.sanitiseTag(5), "");
  assert.equal(A.sanitiseTag("x".repeat(50)).length, 32);
  assert.deepEqual(A.sanitiseTagList(["Work", " WORK ", "todo", ""]), ["todo", "work"]);
  assert.deepEqual(A.sanitiseTagList("nope"), []);
});

test("setTagsFor / getTagsFor", () => {
  const tagged = A.setTagsFor("https://github.com/x", ["Work", "  WORK ", "todo"], {});
  assert.deepEqual(tagged["https://github.com/x"], ["todo", "work"]);
  assert.deepEqual(A.getTagsFor("https://github.com/x#h", tagged), ["todo", "work"]);
  assert.ok(!("https://github.com/x" in A.setTagsFor("https://github.com/x", [], tagged)));
  assert.deepEqual(A.setTagsFor("garbage", ["a"], {}), {});
});

test("setNoteFor / getNoteFor", () => {
  const noted = A.setNoteFor("https://x.com/", "  hi  ", {});
  assert.equal(noted["https://x.com/"], "hi");
  assert.equal(A.getNoteFor("https://x.com/", noted), "hi");
  assert.equal(A.setNoteFor("https://x.com/", "z".repeat(8000), {})["https://x.com/"].length, 4096);
  assert.deepEqual(A.setNoteFor("https://x.com/", "   ", noted), {});
});

test("buildTagIndex / tabMatchesTagFilter", () => {
  const idx = A.buildTagIndex({ a: ["x", "y"], b: ["x"], c: ["z"] });
  assert.equal(idx[0].tag, "x");
  assert.equal(idx[0].count, 2);
  const tagged = A.setTagsFor("https://github.com/x", ["work"], {});
  assert.equal(A.tabMatchesTagFilter("https://github.com/x", tagged, []), true);
  assert.equal(A.tabMatchesTagFilter("https://github.com/x", tagged, ["work"]), true);
  assert.equal(A.tabMatchesTagFilter("https://github.com/x", tagged, ["other"]), false);
});
