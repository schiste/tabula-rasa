# Features

Generated from `feature-registry.js`.

## Automation

- **Focus Existing Tab** (focus-existing) — Focus an existing tab instead of keeping the new duplicate tab.
  - Status: stable
  - Settings: focusExistingEnabled, focusExistingMatchMode, focusExistingIncludePinned
  - UI: settings.html
  - Tags: automation, duplicates
- **Auto-close Duplicates** (duplicates-auto) — Close a tab automatically when navigating to an already-open URL.
  - Status: stable
  - Settings: duplicatesAutoCloseEnabled, duplicatesMatchMode, duplicatesAutoCloseIncludePinned
  - UI: settings.html
  - Tags: automation, duplicates
- **Old Tabs Group** (old-tabs-group) — Move inactive tabs into a dedicated group and optionally collapse or discard them.
  - Status: stable
  - Settings: oldTabsEnabled, oldTabsDays, oldTabsGroupTitle, oldTabsGroupColor, oldTabsCollapse, oldTabsDiscard, oldTabsIncludePinned
  - UI: settings.html
  - Tags: automation, groups, memory
- **Auto-close Old Tabs** (close-old-tabs) — Close tabs that have not been accessed in N days.
  - Status: stable
  - Settings: closeOldTabsEnabled, closeOldTabsDays, closeOldTabsIncludePinned, closeOldTabsExcludeDomains
  - UI: settings.html
  - Tags: automation, cleanup
- **Auto Group Rules** (auto-group-rules) — Auto-group tabs by domain/path into named groups.
  - Status: stable
  - Settings: autoGroupEnabled, autoGroupRules
  - UI: settings.html
  - Tags: automation, groups

## Cleanup

- **Manual Close Actions** (manual-close) — Close individual tabs, domains, or groups from the dashboard.
  - Status: stable
  - UI: dashboard.html
  - Tags: close, undo
- **Duplicate Cleaner (Manual)** (duplicates-manual) — Find duplicate URLs and close newest or oldest duplicates on demand.
  - Status: stable
  - Settings: duplicatesIncludePinned, duplicatesMatchMode
  - UI: settings.html
  - Tags: duplicates, manual

## Core

- **Dashboard Overview** (dashboard-overview) — Central view to browse groups, domains, and tabs with fast actions.
  - Status: stable
  - UI: dashboard.html
  - Tags: dashboard, overview, tabs

## Insights

- **Analytics** (analytics) — Local-only insights, counters, and snapshots of tab activity.
  - Status: stable
  - Settings: analyticsEnabled
  - UI: analytics.html, settings.html
  - Tags: analytics, local

## Navigation

- **Search + Filters** (filters-search) — Filter by pinned status, age, group selection, and search terms.
  - Status: stable
  - Settings: filterPinned, filterAgeDays, groupSelection
  - UI: dashboard.html
  - Tags: search, filters, pinned

## Organization

- **Groups → Domains → Tabs** (group-domain-view) — Hierarchical view that respects tab groups while organizing by domain.
  - Status: stable
  - Settings: viewMode, collapseSubdomains, sortMode, minTabs
  - UI: dashboard.html
  - Tags: groups, domains, sorting
- **Domain-only View** (domain-view) — See domains across all groups or windows in a single list.
  - Status: stable
  - Settings: viewMode, collapseSubdomains, sortMode
  - UI: dashboard.html
  - Tags: domains, sorting

## Privacy

- **Export / Import** (export-import) — Export and import local data as JSON.
  - Status: stable
  - UI: settings.html
  - Tags: export, import

## Sessions

- **Sessions** (sessions) — Save and restore windows with groups and pinned tabs preserved.
  - Status: stable
  - UI: settings.html, dashboard.html
  - Tags: save, restore
- **Snooze Tabs** (snooze) — Temporarily close tabs and restore them later.
  - Status: stable
  - Settings: snoozeDefaultHours
  - UI: settings.html
  - Tags: snooze, restore

