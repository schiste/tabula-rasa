# Tabula Rasa

Tabula Rasa is a privacy-first Chrome tab manager. It is a Manifest V3 extension
that helps you close, group, restore, and understand your open tabs without
sending any of your browsing data off the device.

## Key features

- **Automation**: focus an existing tab instead of opening a duplicate, auto-close
  duplicates, group inactive tabs, and auto-group tabs by domain or path rules.
- **Cleanup and budgets**: close tabs that have been idle for N days and cap the
  number of tabs per domain.
- **Sessions and history**: save and restore sessions, snooze tabs, and reopen
  recently closed tabs from local history.
- **Memory**: optional smart hibernation of inactive tabs under memory pressure.
- **Insights**: local analytics on tab habits, shown in the analytics page.

The full list of features and their settings is in
[docs/FEATURES.md](docs/FEATURES.md) and [docs/SETTINGS.md](docs/SETTINGS.md).
Both files are generated from `feature-registry.js`.

## Privacy

- The extension makes no network calls and loads no remote scripts, styles,
  or images. Favicons come from Chrome's local cache.
- Data is stored with `chrome.storage.local` on your device.
- The only exception is the opt-in "Cross-device settings sync" feature
  (`featureSettingsSync`, off by default). It syncs settings only, never domain
  names, URLs, or history.

## Install for development

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this repository folder.

## Development workflow

```sh
npm install           # install dev dependencies
npm run check         # guard checks (privacy, CSP, nav, storage rules)
npm test              # unit tests (local and deterministic)
git config core.hooksPath scripts/git-hooks   # one-time: enable pre-commit hook
```

The pre-commit hook checks i18n keys, regenerates docs, runs the guard checks,
and runs tests when `node_modules` is present. Bypass it only for emergencies
with `SKIP_TABULA_HOOKS=1`. See [AGENTS.md](AGENTS.md) for the full rules.

Releasing to the Chrome Web Store: see [docs/RELEASING.md](docs/RELEASING.md).

## Project layout

- `manifest.json`: extension manifest, CSP, and permissions.
- `background.js`: service worker; tab automation, snapshots, and history.
- `dashboard.*`, `settings.*`, `features.*`, `analytics.*`: extension pages.
- `popup.*`: toolbar popup.
- `feature-registry.js`: single source of truth for features and settings.
- `shared.js`, `hibernate-policy.js`, `tab-annotations.js`: shared helpers.
- `i18n/`: locale strings (`en.json`, `fr.json`).
- `scripts/`: docs generator, i18n and guard checks, git hooks.
- `docs/`: generated feature and settings reference.
- `icons/`, `logo.png`: extension artwork.

## License

License: not yet specified.
