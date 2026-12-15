#!/usr/bin/env node
// Verifies a release tag (vX.Y.Z) matches manifest.json and package.json versions.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

function readVersion(file) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")).version || null;
}

// Returns a list of error strings (empty when the tag is valid).
function checkTag(tag, manifestVersion, packageVersion) {
  const errors = [];
  if (!tag) return ["no tag given (pass it as an argument or set GITHUB_REF_NAME)"];
  if (!tag.startsWith("v")) errors.push(`tag "${tag}" must start with "v" (expected v${manifestVersion})`);
  else if (tag !== `v${manifestVersion}`) {
    errors.push(`tag "${tag}" does not match manifest.json version "${manifestVersion}" (expected v${manifestVersion})`);
  }
  if (packageVersion != null && packageVersion !== manifestVersion) {
    errors.push(`package.json version "${packageVersion}" does not match manifest.json version "${manifestVersion}"`);
  }
  return errors;
}

function main() {
  const tag = process.argv[2] || process.env.GITHUB_REF_NAME;
  const errors = checkTag(tag, readVersion("manifest.json"), readVersion("package.json"));
  if (errors.length) {
    console.error(errors.map((e) => `FAIL: ${e}`).join("\n"));
    process.exit(1);
  }
  console.log(`OK: ${tag} matches manifest.json and package.json`);
}

if (require.main === module) main();

module.exports = { checkTag };
