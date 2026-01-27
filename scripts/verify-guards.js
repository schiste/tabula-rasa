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

let failed = false;

function fail(message) {
  console.error(`FAIL: ${message}`);
  failed = true;
}

function warn(message) {
  console.warn(`WARN: ${message}`);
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

// Enforce local storage only
const syncMatches = scanForString("chrome.storage.sync", {
  ignore: ["scripts/verify-guards.js"]
});
if (syncMatches.length) {
  fail(`Found chrome.storage.sync usage: ${syncMatches.join(", ")}`);
}

// Enforce no external URLs (ignore docs and tests)
const urlMatches = scanForRegex(/\bhttps?:\/\//g, {
  ignore: ["docs", "tests.js", "shared.js", "icons", "AGENTS.md"]
});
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
  const currentSpan = `<span class="header-link current" aria-current="page">${page.current}</span>`;
  if (!html.includes(currentSpan)) {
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
if (!fileExists("docs/FEATURES.md")) warn("Missing docs/FEATURES.md (run scripts/generate-docs.js)");
if (!fileExists("docs/SETTINGS.md")) warn("Missing docs/SETTINGS.md (run scripts/generate-docs.js)");

if (failed) {
  process.exit(1);
}

console.log("All guard checks passed.");

function scanForString(needle, options = {}) {
  return scanForRegex(new RegExp(escapeRegExp(needle), "g"), options);
}

function scanForRegex(regex, options = {}) {
  const ignore = new Set(options.ignore || []);
  const matches = [];
  const files = listFiles(ROOT);
  for (const file of files) {
    const rel = path.relative(ROOT, file);
    if (ignoreMatch(rel, ignore)) continue;
    const data = fs.readFileSync(file, "utf8");
    if (regex.test(data)) {
      matches.push(rel);
    }
  }
  return matches;
}

function listFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function ignoreMatch(rel, ignore) {
  for (const item of ignore) {
    if (rel === item) return true;
    if (rel.startsWith(`${item}${path.sep}`)) return true;
  }
  return false;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
