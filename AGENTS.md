# AGENTS.md — Tabula Rasa Development Guardrails

These instructions ensure new work stays consistent, private, and stable.

## Core principles
- **Privacy-first**: no external network calls or remote assets. Keep everything local.
- **Local-only storage**: use `chrome.storage.local` for settings, sessions, analytics, snoozes.
  - Sole exception: `chrome.storage.sync` is allowed ONLY for the opt-in "Cross-device settings sync" feature
    (setting `featureSettingsSync`, default off). It must never sync domain names, URLs, or history,
    and its code lives only in `settings.js`.
- **Single source of truth**: all features and settings are documented in `feature-registry.js`.

## Feature registry & docs (must follow)
- When adding or changing a feature, **update `feature-registry.js`**:
  - Add/modify the feature entry in `FEATURE_REGISTRY`.
  - Add/modify any related settings in `SETTINGS_DOCS`.
- Re-generate docs after updates:
  - `node scripts/generate-docs.js`
  - This updates `docs/FEATURES.md` and `docs/SETTINGS.md`.
- The in-app Features page (`features.html` + `features.js`) reads from the registry only. Do not hardcode features elsewhere.

## UI navigation consistency
- All pages (`dashboard.html`, `settings.html`, `analytics.html`, `features.html`) must include header links:
  - Dashboard / Settings / Features / Analytics
  - The current page **must** be a non-clickable `<span class="header-link current" aria-current="page">…</span>`.
- If you add a new top-level page, update the header on all pages.

## Privacy/CSP rules
- `manifest.json` CSP must **not** allow remote images or scripts.
  - Allowed: `img-src 'self' data:`
- Favicons must be local-only:
  - Use `icons/globe.svg` as fallback.
  - Never fetch `https://...` favicons or use remote URLs.
  - Chrome's `_favicon` API **is** permitted: it serves favicons from
    Chrome's local cache via `chrome-extension://<id>/_favicon/?pageUrl=…`,
    which is `'self'` from CSP's perspective and makes no new network
    requests. Use the `faviconUrlForTab(tab)` helper in `dashboard.js`
    rather than reaching for `tab.favIconUrl` directly.
  - Required manifest piece (already in place): the `"favicon"` permission.
    Do **not** add a `web_accessible_resources` entry for `_favicon/*`: extension
    pages don't need it, and exposing it to `<all_urls>` lets any site detect
    the extension.

## Automation safety
- Any tabs created by the extension (sessions, snooze restore, batch actions) **must be suppressed**
  to avoid auto-close/auto-group feedback loops:
  - Send `chrome.runtime.sendMessage({ type: "tabs:suppress", tabIds })` as soon as IDs exist.
- If you add new automation, ensure it respects suppression and pinned-tab safety settings.
- Any extension-initiated tab close must record closed history before removal (via `closeTabsRecorded`), must never close audible or incognito tabs, and must never close pinned tabs unless the user explicitly opted in through an `*IncludePinned` setting (default off).
- Never bind the Backspace key to destructive actions.

## Settings consistency
- All new settings must:
  - Be added to `SETTINGS_DEFAULTS` in `settings.js`.
  - Be documented in `SETTINGS_DOCS` in `feature-registry.js`.
  - Be wired to UI in `settings-page.js`.

## i18n consistency
- Every `data-i18n="key"` attribute referenced from any `*.html` page **must**
  have a matching entry in **every** locale file under `i18n/` (currently
  `i18n/en.json` and `i18n/fr.json`).
- Same rule applies to keys referenced from JS via `t("key")` calls
  (`analytics.js`, `dashboard.js`, etc.).
- Run `node scripts/check-i18n.js` before committing any UI change. The
  script exits non-zero on any missing key. Treat this as a hard gate —
  missing keys silently degrade to displaying the raw key string in the UI.
- When adding a new locale, copy `i18n/en.json` as the seed and translate
  every key. The audit script will flag the file the moment a new key
  is added without a translation in the new locale.

## Pre-commit hook (one-time setup after clone)
- Run once after cloning:
  ```
  git config core.hooksPath scripts/git-hooks
  ```
  This points git at the tracked `scripts/git-hooks/` directory (instead of
  the per-clone `.git/hooks/`), so every commit runs:
    1. `node scripts/check-i18n.js` — blocks on missing i18n keys.
    2. `node scripts/generate-docs.js` — blocks if the generated docs would
       differ from what's committed (i.e., the registry changed but
       `docs/FEATURES.md` / `docs/SETTINGS.md` weren't re-staged).
    3. `node scripts/verify-guards.js` — blocks on privacy, CSP, header, and storage violations.
    4. `npm test` — only when `node_modules` is present.
  Run `npm run check` to execute the same guard checks manually before committing.
- Bypass for emergency commits: `SKIP_TABULA_HOOKS=1 git commit …`.

## Analytics
- Analytics is local-only.
- If you add new actions (close/restore/auto-clean), increment analytics via
  `chrome.runtime.sendMessage({ type: "analytics:increment", key, delta })`.
- Keep snapshot logic in `background.js` the source of truth for history.

## Tests
- If you add a new helper in `shared.js`, add a small check in `tests.js`.
- Keep tests local and deterministic (no network).
