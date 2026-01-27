# AGENTS.md — Tabula Rasa Development Guardrails

These instructions ensure new work stays consistent, private, and stable.

## Core principles
- **Privacy-first**: no external network calls or remote assets. Keep everything local.
- **Local-only storage**: use `chrome.storage.local` for settings, sessions, analytics, snoozes.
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

## Automation safety
- Any tabs created by the extension (sessions, snooze restore, batch actions) **must be suppressed**
  to avoid auto-close/auto-group feedback loops:
  - Send `chrome.runtime.sendMessage({ type: "tabs:suppress", tabIds })` as soon as IDs exist.
- If you add new automation, ensure it respects suppression and pinned-tab safety settings.

## Settings consistency
- All new settings must:
  - Be added to `SETTINGS_DEFAULTS` in `settings.js`.
  - Be documented in `SETTINGS_DOCS` in `feature-registry.js`.
  - Be wired to UI in `settings-page.js`.

## Analytics
- Analytics is local-only.
- If you add new actions (close/restore/auto-clean), increment analytics via
  `chrome.runtime.sendMessage({ type: "analytics:increment", key, delta })`.
- Keep snapshot logic in `background.js` the source of truth for history.

## Tests
- If you add a new helper in `shared.js`, add a small check in `tests.js`.
- Keep tests local and deterministic (no network).
