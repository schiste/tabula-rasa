#!/usr/bin/env node
/**
 * i18n key audit
 * --------------
 * Walks every `*.html` and `*.js` file in the repo (excluding `node_modules/`,
 * `dist/`, `_locales/`, `scripts/`) and collects every i18n key referenced via
 *   - `data-i18n="key"`             (HTML attribute — text content)
 *   - `data-i18n-tooltip="key"`     (HTML attribute — custom tooltip)
 *   - `data-i18n-placeholder="key"` (HTML attribute — input placeholder)
 *   - `data-i18n-title="key"`       (HTML attribute — title attribute)
 *   - `data-i18n-aria-label="key"`  (HTML attribute — aria-label)
 *   - `t("key")` / `t('key')`       (JS call site)
 *
 * Then loads every JSON file in `i18n/` and verifies that each referenced key
 * exists in every locale. Reports per-locale per-key misses to stderr and
 * exits non-zero if any are missing — making this safe to wire into CI or a
 * pre-commit hook (see AGENTS.md → "i18n consistency").
 *
 * No dependencies; works on any Node ≥ 16.
 */

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "..");
const LOCALE_DIR = path.join(REPO_ROOT, "i18n");
const SCAN_EXTENSIONS = new Set([".html", ".js"]);
const IGNORE_DIRS = new Set(["node_modules", "dist", "_locales", "scripts", ".git"]);

// `data-i18n[-<variant>]?="key"` and `t("key")` / `t('key')`. Allows hyphens,
// underscores, alphanumerics, and dots in keys (covers existing conventions).
// Variant suffixes scanned: `-tooltip`, `-placeholder`, `-title`, `-aria-label`.
const KEY_CHARSET = "[A-Za-z0-9_.-]+";
const HTML_ATTR_RE = new RegExp(
  `data-i18n(?:-tooltip|-placeholder|-title|-aria-label)?="(${KEY_CHARSET})"`,
  "g"
);
const JS_CALL_RE = new RegExp(`\\bt\\(\\s*["'](${KEY_CHARSET})["']\\s*[,)]`, "g");

/** Recursively walk a directory and yield file paths under `SCAN_EXTENSIONS`. */
function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      yield* walk(full);
    } else if (SCAN_EXTENSIONS.has(path.extname(entry.name))) {
      yield full;
    }
  }
}

/** Returns Map<key, Set<file>> of every i18n reference found in the repo. */
function collectReferencedKeys() {
  const refs = new Map();
  const record = (key, file) => {
    if (!refs.has(key)) refs.set(key, new Set());
    refs.get(key).add(path.relative(REPO_ROOT, file));
  };
  for (const file of walk(REPO_ROOT)) {
    const text = fs.readFileSync(file, "utf8");
    const ext = path.extname(file);
    if (ext === ".html") {
      for (const m of text.matchAll(HTML_ATTR_RE)) record(m[1], file);
    } else if (ext === ".js") {
      // The check script itself contains the regex literals — skip self-scan.
      if (path.resolve(file) === path.resolve(__filename)) continue;
      for (const m of text.matchAll(JS_CALL_RE)) record(m[1], file);
    }
  }
  return refs;
}

/** Returns Map<localeName, Set<key>> for every JSON file in `i18n/`. */
function collectLocaleKeys() {
  const locales = new Map();
  if (!fs.existsSync(LOCALE_DIR)) {
    console.error(`[check-i18n] FATAL: locale dir not found at ${LOCALE_DIR}`);
    process.exit(2);
  }
  for (const entry of fs.readdirSync(LOCALE_DIR)) {
    if (!entry.endsWith(".json")) continue;
    const file = path.join(LOCALE_DIR, entry);
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      const name = path.basename(entry, ".json");
      locales.set(name, new Set(Object.keys(data)));
    } catch (err) {
      console.error(`[check-i18n] FATAL: cannot parse ${file}: ${err.message}`);
      process.exit(2);
    }
  }
  if (locales.size === 0) {
    console.error(`[check-i18n] FATAL: no JSON locale files found in ${LOCALE_DIR}`);
    process.exit(2);
  }
  return locales;
}

function main() {
  const refs = collectReferencedKeys();
  const locales = collectLocaleKeys();

  // Per-locale: keys referenced in the codebase but absent from the locale.
  const missingByLocale = new Map();
  for (const [locale, keys] of locales) missingByLocale.set(locale, []);
  for (const [key, files] of refs) {
    for (const [locale, keys] of locales) {
      if (!keys.has(key)) {
        missingByLocale.get(locale).push({ key, files: [...files] });
      }
    }
  }

  // Per-locale: keys present in the locale but referenced nowhere (orphaned).
  // Reported as a warning, not a failure — orphans are stale, not broken.
  const orphansByLocale = new Map();
  for (const [locale, keys] of locales) {
    const orphans = [];
    for (const k of keys) {
      if (!refs.has(k)) orphans.push(k);
    }
    orphansByLocale.set(locale, orphans);
  }

  let totalMissing = 0;
  for (const [locale, misses] of missingByLocale) {
    if (!misses.length) continue;
    console.error(`\n[check-i18n] ${locale}: ${misses.length} missing key(s)`);
    misses.sort((a, b) => a.key.localeCompare(b.key));
    for (const { key, files } of misses) {
      console.error(`  - ${key}    (referenced in: ${files.join(", ")})`);
    }
    totalMissing += misses.length;
  }

  let totalOrphans = 0;
  for (const [locale, orphans] of orphansByLocale) {
    if (!orphans.length) continue;
    totalOrphans += orphans.length;
    console.warn(`\n[check-i18n] ${locale}: ${orphans.length} orphaned key(s) (present in locale but unreferenced)`);
    if (process.env.I18N_LIST_ORPHANS === "1") {
      orphans.sort();
      for (const k of orphans) console.warn(`  - ${k}`);
    } else {
      console.warn(`  (set I18N_LIST_ORPHANS=1 to list them)`);
    }
  }

  if (totalMissing === 0) {
    console.log(`[check-i18n] OK — ${refs.size} key(s) referenced, all present in ${locales.size} locale(s).`);
  }

  // Orphans are advisory. Missing keys are blocking — they ship as raw key
  // strings in the UI, which is a real bug.
  process.exit(totalMissing === 0 ? 0 : 1);
}

main();
