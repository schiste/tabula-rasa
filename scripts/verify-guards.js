const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

const requiredFiles = [
  "AGENTS.md",
  "feature-registry.js",
  "scripts/generate-docs.js",
  "dashboard.html",
  "settings.html",
  "analytics.html",
  "features.html",
  "manifest.json"
];

const pages = [
  { file: "dashboard.html", current: "Dashboard" },
  { file: "settings.html", current: "Settings" },
  { file: "features.html", current: "Features" },
  { file: "analytics.html", current: "Analytics" }
];

const headerLinks = ["Dashboard", "Settings", "Features", "Analytics"];

// Only these extensions are scanned for remote URLs (binary assets are skipped).
const TEXT_EXTENSIONS = new Set([".js", ".html", ".css", ".json", ".md"]);

// Files allowed to reference chrome.storage.sync. Sync is an opt-in feature
// (featureSettingsSync, default off) and lives only in settings.js.
const SYNC_ALLOWED = new Set(["settings.js"]);
// Documentation and the registry text that describes the sync feature.
const SYNC_IGNORED = new Set(["feature-registry.js", "scripts/verify-guards.js"]);

// Files/dirs excluded from the external URL scan (docs, tests, shared helpers).
// Dev-only files (tests, npm metadata) never ship in the extension, so URL fixtures there are fine.
const URL_IGNORED = ["docs", "test", "tests.js", "icons", "AGENTS.md", "README.md", "package.json", "package-lock.json", "scripts/verify-guards.js", "scripts/cws-upload.js"];

// SVG namespace identifier is not a network request.
const URL_ALLOWLIST = ["http://www.w3.org/2000/svg"];

// Matches a URL with at least one host character, so bare "http://" or
// "https://" string-prefix checks are not flagged.
const URL_REGEX = /https?:\/\/[A-Za-z0-9.-]+/;

let failed = false;

function fail(message) {
  console.error(`FAIL: ${message}`);
  failed = true;
}

function fileExists(relativePath) {
  return fs.existsSync(path.join(ROOT, relativePath));
}

for (const file of requiredFiles) {
  if (!fileExists(file)) {
    fail(`Missing required file: ${file}`);
  }
}

// Manifest CSP check
try {
  const manifestPath = path.join(ROOT, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const csp = manifest.content_security_policy && manifest.content_security_policy.extension_pages;
  if (!csp) {
    fail("manifest.json missing content_security_policy.extension_pages");
  } else {
    if (!csp.includes("img-src 'self' data:")) {
      fail("CSP must include: img-src 'self' data:");
    }
    if (csp.includes("https:") || csp.includes("http:") || csp.includes("chrome:")) {
      fail("CSP should not allow remote or chrome image sources.");
    }
  }
} catch (err) {
  fail(`Failed to parse manifest.json: ${err.message}`);
}

// chrome.storage.sync: only the opt-in settings sync in settings.js.
const syncViolations = listFiles(ROOT)
  .map((file) => path.relative(ROOT, file))
  .filter((rel) => path.extname(rel) === ".js")
  .filter((rel) => !SYNC_ALLOWED.has(rel) && !SYNC_IGNORED.has(rel))
  .filter((rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").includes("chrome.storage.sync"));
if (syncViolations.length) {
  fail(`chrome.storage.sync is only allowed in settings.js (opt-in sync): ${syncViolations.join(", ")}`);
}

// Enforce no remote URLs outside comments.
const urlMatches = [];
for (const file of listFiles(ROOT)) {
  const rel = path.relative(ROOT, file);
  if (isIgnored(rel, URL_IGNORED)) continue;
  if (!TEXT_EXTENSIONS.has(path.extname(rel))) continue;
  let code = fs.readFileSync(file, "utf8");
  for (const allowed of URL_ALLOWLIST) {
    code = code.split(allowed).join("");
  }
  if (path.extname(rel) === ".js" || path.extname(rel) === ".css") {
    code = stripComments(code, path.extname(rel));
  }
  if (URL_REGEX.test(code)) {
    urlMatches.push(rel);
  }
}
if (urlMatches.length) {
  fail(`Found external URLs: ${urlMatches.join(", ")}`);
}

// Ensure features page uses registry script
if (fileExists("features.html")) {
  const html = fs.readFileSync(path.join(ROOT, "features.html"), "utf8");
  if (!html.includes("feature-registry.js")) {
    fail("features.html must include feature-registry.js");
  }
}

// Header nav checks
for (const page of pages) {
  if (!fileExists(page.file)) continue;
  const html = fs.readFileSync(path.join(ROOT, page.file), "utf8");
  if (!html.includes("header-actions")) {
    fail(`${page.file} missing header-actions`);
  }
  for (const label of headerLinks) {
    if (!html.includes(`>${label}<`)) {
      fail(`${page.file} missing header link/label: ${label}`);
    }
  }
  if (!hasCurrentPageSpan(html, page.current)) {
    fail(`${page.file} must mark current page as non-clickable span for ${page.current}`);
  }
}

// Feature registry sanity
try {
  const registry = require(path.join(ROOT, "feature-registry.js"));
  if (!Array.isArray(registry.FEATURE_REGISTRY) || registry.FEATURE_REGISTRY.length === 0) {
    fail("FEATURE_REGISTRY is empty or missing");
  }
  if (!Array.isArray(registry.SETTINGS_DOCS) || registry.SETTINGS_DOCS.length === 0) {
    fail("SETTINGS_DOCS is empty or missing");
  }
} catch (err) {
  fail(`Failed to load feature-registry.js: ${err.message}`);
}

// Docs existence (non-fatal)
if (!fileExists("docs/FEATURES.md")) console.warn("WARN: Missing docs/FEATURES.md (run scripts/generate-docs.js)");
if (!fileExists("docs/SETTINGS.md")) console.warn("WARN: Missing docs/SETTINGS.md (run scripts/generate-docs.js)");

if (failed) {
  process.exit(1);
}

console.log("OK");
process.exit(0);

// A current-page marker is a <span> whose attributes include a class list
// containing both "header-link" and "current", plus aria-current="page". Other
// attributes and their order are ignored. The span text must be the page name.
function hasCurrentPageSpan(html, label) {
  const spanRegex = /<span\b([^>]*)>([^<]*)<\/span>/g;
  let match;
  while ((match = spanRegex.exec(html)) !== null) {
    const attrs = match[1];
    const classMatch = attrs.match(/\bclass\s*=\s*["']([^"']*)["']/);
    const classes = classMatch ? classMatch[1].split(/\s+/) : [];
    const hasAria = /\baria-current\s*=\s*["']page["']/.test(attrs);
    if (classes.includes("header-link") && classes.includes("current") && hasAria && match[2].trim() === label) {
      return true;
    }
  }
  return false;
}

// Removes // and /* */ comments while leaving string and template literals intact,
// so that "https://host" inside a string is still detected.
function stripComments(source) {
  let out = "";
  let i = 0;
  let quote = null;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function listFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    // Skip dependencies and dot-directories (.git, .github, .claude agent worktrees, ...).
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function isIgnored(rel, ignore) {
  for (const item of ignore) {
    if (rel === item) return true;
    if (rel.startsWith(`${item}${path.sep}`)) return true;
  }
  return false;
}
