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
- **Domain Budget** (domain-budget) — Set a max number of tabs per domain. Oldest tabs auto-close when exceeded.
  - Status: stable
  - UI: settings.html
  - Tags: budget, domain, limit
- **Regex Auto-Group** (regex-auto-group) — Use regex patterns in auto-group rules for flexible URL matching.
  - Status: stable
  - UI: settings.html
  - Tags: regex, groups, rules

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
- **Close localhost / IP tabs** (close-localhost-and-ip) — One-click cleanup that closes every tab whose hostname is `localhost`, an IP literal (IPv4 or IPv6), or ends in `.local` (mDNS). Pinned tabs are always preserved. Useful after a long dev / debugging session. Reachable from both the dashboard and the toolbar popup.
  - Status: stable
  - UI: dashboard.html, popup.html
  - Tags: dev, cleanup, localhost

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
- **Achievements** (achievements) — Unlock milestones based on your browsing stats and tab habits.
  - Status: stable
  - UI: achievements.html
  - Tags: achievements, milestones, local
- **Activity Log** (activity-log) — Timestamped log of tab events: open, close, group, snooze, discard.
  - Status: stable
  - UI: activity.html
  - Tags: activity, log, events
- **Tab Heatmap** (heatmap) — Visual 7×24 heatmap of tab activity by day and hour.
  - Status: stable
  - UI: analytics.html
  - Tags: heatmap, analytics, visual
- **Smart Suggestions** (smart-suggestions) — Actionable suggestions to close stale tabs, group similar domains, etc.
  - Status: stable
  - UI: dashboard.html
  - Tags: suggestions, smart, cleanup
- **Dependency Graph** (dependency-graph) — Track parent→child navigation chains between tabs.
  - Status: experimental
  - Tags: dependency, graph, navigation
- **Predictive Preload** (predictive-preload) — Pre-render frequently visited pages using Speculation Rules API. Enabling it asks Chrome for broad host access (permission prompt). Only pages on the same site as the current tab are preloaded.
  - Status: experimental
  - Settings: preloadMinConfidence, preloadMaxUrls
  - UI: popup.html, settings.html
  - Tags: predictive, preload, patterns, performance
- **AI Tab Clustering** (ai-clustering) — Use on-device AI to cluster tabs by topic (requires Chrome AI APIs).
  - Status: experimental
  - UI: dashboard.html
  - Tags: ai, clustering, topics
- **Tab Summaries** (tab-summaries) — Generate content summaries for each tab using the on-device Summarizer API. Enabling it asks Chrome for host access (permission prompt) so page text can be read locally.
  - Status: experimental
  - UI: dashboard.html
  - Tags: ai, summary
- **Language Detection** (language-detection) — Detect tab language and filter tabs by language.
  - Status: experimental
  - UI: dashboard.html
  - Tags: ai, language
- **AI Group Naming** (ai-naming) — Auto-generate group names using on-device AI.
  - Status: experimental
  - UI: dashboard.html
  - Tags: ai, naming, groups
- **AI Semantic Search** (ai-search) — Search tabs by meaning using on-device AI.
  - Status: experimental
  - UI: dashboard.html
  - Tags: ai, semantic, search

## Memory

- **Discard Manager** (discard-manager) — Bulk discard or undiscard tabs to free memory.
  - Status: stable
  - UI: dashboard.html
  - Tags: discard, memory, performance
- **Smart Hibernate** (smart-hibernate) — Auto-discard inactive tabs across three configurable memory-pressure thresholds (mild/high/critical), with logarithmic age weighting, per-domain score offsets, per-window fair-share stratification, adaptive count scaling with candidate population, and a refusal-reason histogram in Analytics.
  - Status: experimental
  - UI: settings.html, analytics.html
  - Tags: hibernate, memory, performance

## Navigation

- **Search + Filters** (filters-search) — Filter by pinned status, age, group selection, and search terms.
  - Status: stable
  - Settings: filterPinned, filterAgeDays, groupSelection
  - UI: dashboard.html
  - Tags: search, filters, pinned
- **Dashboard search (⌘K / Ctrl+K)** (dashboard-search) — Plain-text fuzzy search across every open tab's title, URL, and group name. Tokens are AND-matched (every typed word must appear somewhere); arrow keys navigate, Enter activates the focused tab. No AI, no network — pure local filtering.
  - Status: stable
  - UI: dashboard.html
  - Tags: search, navigation, keyboard

## Organisation

- **Tab tags & notes** (tab-tags-and-notes) — Per-URL tags and free-form notes on every tab in the dashboard. Tags appear as inline chips (click to filter, × to remove); notes open a sticky-note style textarea below the row. Saved per-URL (not per-tab-id), so re-opening the same page from history restores annotations. Tags also surface in a toolbar filter strip with usage counts.
  - Status: stable
  - UI: dashboard.html
  - Tags: tags, notes, annotations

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
- **Manual Tab Grouping** (manual-grouping) — Add a tab to an existing group or create a new group from the dashboard.
  - Status: stable
  - UI: dashboard.html
  - Tags: groups, manual, dashboard

## Power User

- **Keyboard Shortcuts** (keyboard-shortcuts) — Cmd/Ctrl shortcuts for close-duplicates, snooze, dashboard, reading queue.
  - Status: stable
  - Tags: shortcuts, keyboard
- **Omnibox Tab Search** (omnibox-search) — Type 'tr' in the address bar then search open tabs by title or URL.
  - Status: stable
  - Tags: omnibox, search

## Privacy

- **Export / Import** (export-import) — Export and import local data as JSON.
  - Status: stable
  - UI: settings.html
  - Tags: export, import

## Productivity

- **Reading Queue** (reading-queue) — Right-click any tab to add it to a local reading queue for later.
  - Status: stable
  - UI: popup.html
  - Tags: reading, queue, later
- **Split View** (split-view) — Track and remember split view tab pairs in Chrome.
  - Status: experimental
  - UI: dashboard.html
  - Tags: split_view, window

## Protection

- **Pinned Tab Guardian** (pinned-guardian) — Detect accidental unpins and automatically re-pin the tab.
  - Status: stable
  - Tags: pinned, guardian, protect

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
- **Closed Tab History** (closed-history) — Track recently closed tabs, including tabs closed by automations (old-tab cleanup, duplicates, domain budgets), and quickly restore them. Incognito tabs are never recorded.
  - Status: stable
  - Tags: closed, history, restore
- **Workspace Profiles** (workspaces) — Save and restore named sets of tabs as workspace profiles.
  - Status: stable
  - UI: dashboard.html
  - Tags: workspace, profile, save
- **Window Profiles** (window-profiles) — Save and restore window positions and sizes.
  - Status: experimental
  - Tags: window, profile, layout

## Storage

- **Settings export / import** (settings-backup) — Export every Tabula Rasa setting (and stored data) as JSON to the clipboard, or import a previously-exported snapshot. Useful for moving config between profiles or sharing tuned domain weights with a teammate.
  - Status: stable
  - UI: settings.html
  - Tags: backup, config, portability
- **Cross-device settings sync** (settings-cross-device-sync) — Opt-in (off by default). When enabled, portable preferences (feature toggles, hibernation tuning, language, theme, view mode) roam through chrome.storage.sync to Chrome profiles signed into the same Google account. Never synced: domain-identifying settings (domain budgets, hibernation domain weights), closed-tab history, snoozes, sessions, workspaces, analytics. Turning it off clears what the extension wrote to sync. Conflicts use Chrome's last-write-wins.
  - Status: stable
  - UI: settings.html
  - Tags: sync, portability, preferences

