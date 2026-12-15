#!/usr/bin/env node
// Usage: node scripts/bump-version.js X.Y.Z  (updates manifest.json and package.json)
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const FILES = ["manifest.json", "package.json"];
const SEMVER = /^\d+\.\d+\.\d+$/;

// Returns >0 if a is greater than b, <0 if less, 0 if equal.
function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

// Returns an error string, or null when `next` is a valid bump from `current`.
function validateBump(next, current) {
  if (!SEMVER.test(next || "")) return `"${next}" is not a valid version (expected X.Y.Z)`;
  if (compareVersions(next, current) <= 0) return `new version ${next} must be greater than current ${current}`;
  return null;
}

// Replaces only the top-level "version" value so the file's formatting is untouched.
function setVersionInText(text, next) {
  return text.replace(/^(\s*"version"\s*:\s*")[^"]*(")/m, `$1${next}$2`);
}

function main() {
  const next = process.argv[2];
  const manifestPath = path.join(ROOT, "manifest.json");
  const current = JSON.parse(fs.readFileSync(manifestPath, "utf8")).version;
  const error = validateBump(next, current);
  if (error) {
    console.error(`FAIL: ${error}`);
    process.exit(1);
  }
  for (const file of FILES) {
    const p = path.join(ROOT, file);
    if (!fs.existsSync(p)) continue;
    const text = fs.readFileSync(p, "utf8");
    if (file !== "manifest.json" && !JSON.parse(text).version) {
      console.log(`${file}: no "version" field, left unchanged`);
      continue;
    }
    const updated = setVersionInText(text, next);
    if (JSON.parse(updated).version !== next) {
      console.error(`FAIL: could not set version in ${file}`);
      process.exit(1);
    }
    fs.writeFileSync(p, updated);
    console.log(`${file}: ${current} -> ${next}`);
  }
}

if (require.main === module) main();

module.exports = { compareVersions, validateBump, setVersionInText };
