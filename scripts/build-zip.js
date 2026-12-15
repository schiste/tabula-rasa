#!/usr/bin/env node
// Builds dist/tabula-rasa-<version>.zip containing only shipped extension files.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");

const EXCLUDED_DIRS = ["test", "scripts", "docs", ".github", "node_modules", "dist"];
const EXCLUDED_FILES = [
  "tests.js",
  "tests.html",
  "package.json",
  "package-lock.json",
  "eslint.config.js",
  "jsconfig.json",
  "README.md",
  "AGENTS.md",
  ".gitignore"
];

function isExcluded(rel) {
  const p = rel.split(path.sep).join("/");
  if (p.endsWith(".md")) return true;
  if (EXCLUDED_FILES.includes(p)) return true;
  // Dot-files/dirs (.github, .gitignore, .claude, ...) never ship.
  if (p.split("/").some((seg) => seg.startsWith("."))) return true;
  return EXCLUDED_DIRS.some((d) => p === d || p.startsWith(`${d}/`));
}

// Every file the manifest points at, as zip-root-relative paths.
function manifestReferences(manifest) {
  const refs = new Set();
  const add = (v) => {
    if (typeof v === "string" && v) refs.add(v.replace(/^\//, ""));
  };
  const addIcons = (icons) => {
    if (icons && typeof icons === "object") Object.values(icons).forEach(add);
  };
  addIcons(manifest.icons);
  if (manifest.background) add(manifest.background.service_worker);
  if (manifest.action) {
    add(manifest.action.default_popup);
    addIcons(manifest.action.default_icon);
  }
  add(manifest.options_page);
  if (manifest.options_ui) add(manifest.options_ui.page);
  if (manifest.default_locale) add(`_locales/${manifest.default_locale}/messages.json`);
  return [...refs];
}

function validateFileList(files, manifest) {
  const errors = [];
  const set = new Set(files);
  if (!set.has("manifest.json")) errors.push("manifest.json is not at the zip root");
  for (const ref of manifestReferences(manifest)) {
    if (!set.has(ref)) errors.push(`manifest references missing file: ${ref}`);
  }
  for (const f of files) {
    if (isExcluded(f)) errors.push(`excluded path slipped in: ${f}`);
  }
  return errors;
}

function listShippedFiles() {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" });
  return out
    .split("\0")
    .filter(Boolean)
    .filter((f) => fs.existsSync(path.join(ROOT, f)))
    .filter((f) => !isExcluded(f))
    .sort();
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  const files = listShippedFiles();
  const errors = validateFileList(files, manifest);
  if (errors.length) {
    console.error("Build validation failed:\n" + errors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }
  const distDir = path.join(ROOT, "dist");
  fs.mkdirSync(distDir, { recursive: true });
  const zipPath = path.join(distDir, `tabula-rasa-${manifest.version}.zip`);
  fs.rmSync(zipPath, { force: true });
  try {
    execFileSync("zip", ["-X", "-q", zipPath, "-@"], { cwd: ROOT, input: files.join("\n") + "\n" });
  } catch (err) {
    console.error(`zip failed: ${err.message}`);
    process.exit(1);
  }
  // Re-validate what actually landed in the archive.
  const listing = execFileSync("zipinfo", ["-1", zipPath], { encoding: "utf8" })
    .split("\n")
    .filter((l) => l && !l.endsWith("/"));
  const zipErrors = validateFileList(listing, manifest);
  if (zipErrors.length) {
    console.error("Zip validation failed:\n" + zipErrors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }
  const kb = (fs.statSync(zipPath).size / 1024).toFixed(1);
  console.log(`Built ${path.relative(ROOT, zipPath)}: ${listing.length} files, ${kb} KB`);
}

if (require.main === module) main();

module.exports = { isExcluded, manifestReferences, validateFileList };
