# Settings Reference

Generated from `feature-registry.js`.

## Appearance

- **Achievement date display** (`achievementsDateStyle`)
  - Type: enum
  - Default: "relative"
  - Show achievement unlock time as relative or absolute.
- **Achievement date format** (`achievementsDateFormat`)
  - Type: enum
  - Default: "locale"
  - Date format used for absolute achievement timestamps.
- **Achievement time format** (`achievementsDateClock`)
  - Type: enum
  - Default: "24h"
  - Choose 12-hour or 24-hour clock for achievement timestamps.

## Automation

- **Focus existing tab** (`focusExistingEnabled`)
  - Type: boolean
  - Default: false
  - When a duplicate opens, focus the existing tab.
- **Focus match mode** (`focusExistingMatchMode`)
  - Type: enum
  - Default: "ignoreTracking"
  - How to normalize URLs when matching duplicates.
- **Focus include pinned** (`focusExistingIncludePinned`)
  - Type: boolean
  - Default: false
  - Allow pinned duplicates to be closed.
- **Auto-close duplicates** (`duplicatesAutoCloseEnabled`)
  - Type: boolean
  - Default: false
  - Automatically close a tab when navigating to an already-open URL.
- **Duplicate match mode** (`duplicatesMatchMode`)
  - Type: enum
  - Default: "ignoreTracking"
  - Normalize URLs to detect duplicates.
- **Auto-close include pinned** (`duplicatesAutoCloseIncludePinned`)
  - Type: boolean
  - Default: false
  - Allow pinned duplicates to be closed automatically.
- **Old tabs group enabled** (`oldTabsEnabled`)
  - Type: boolean
  - Default: false
  - Move inactive tabs into a dedicated group.
- **Old tabs days** (`oldTabsDays`)
  - Type: number
  - Default: 2
  - Move tabs after N days of inactivity.
- **Old tabs group name** (`oldTabsGroupTitle`)
  - Type: string
  - Default: "Old tabs"
  - Title of the old tabs group.
- **Old tabs group color** (`oldTabsGroupColor`)
  - Type: enum
  - Default: "grey"
  - Color of the old tabs group.
- **Collapse old tabs group** (`oldTabsCollapse`)
  - Type: boolean
  - Default: true
  - Collapse the old tabs group after moving tabs.
- **Discard old tabs** (`oldTabsDiscard`)
  - Type: boolean
  - Default: false
  - Discard tabs after moving to save memory.
- **Include pinned (old tabs)** (`oldTabsIncludePinned`)
  - Type: boolean
  - Default: false
  - Allow pinned tabs to be moved into the old tabs group.
- **Auto-close old tabs** (`closeOldTabsEnabled`)
  - Type: boolean
  - Default: false
  - Automatically close tabs older than N days.
- **Close after days** (`closeOldTabsDays`)
  - Type: number
  - Default: 7
  - Number of days before closing old tabs.
- **Include pinned (close old)** (`closeOldTabsIncludePinned`)
  - Type: boolean
  - Default: false
  - Allow pinned tabs to be closed automatically.
- **Exclude domains** (`closeOldTabsExcludeDomains`)
  - Type: string
  - Default: ""
  - Comma-separated list of domains never to auto-close.
- **Auto grouping enabled** (`autoGroupEnabled`)
  - Type: boolean
  - Default: false
  - Enable auto-group rules for new navigations.
- **Auto group rules** (`autoGroupRules`)
  - Type: array
  - Default: []
  - List of rules mapping domains/paths to groups.

## Dashboard

- **Scope** (`scope`)
  - Type: enum
  - Default: "all"
  - Choose whether the dashboard shows all windows or just the current window.
- **View mode** (`viewMode`)
  - Type: enum
  - Default: "group-domain"
  - Controls layout: groups → domains, groups only, domains only, or flat.
- **Sort mode** (`sortMode`)
  - Type: enum
  - Default: "lastAccessAsc"
  - Sort by last access or alphabetically.
- **Collapse subdomains** (`collapseSubdomains`)
  - Type: boolean
  - Default: false
  - Group mail.example.com and docs.example.com into example.com.
- **Min tabs** (`minTabs`)
  - Type: number
  - Default: 1
  - Hide buckets with fewer than this many tabs.
- **Pinned filter** (`filterPinned`)
  - Type: enum
  - Default: "all"
  - Show only pinned, only unpinned, or all.
- **Age filter** (`filterAgeDays`)
  - Type: number
  - Default: 0
  - Show only tabs last accessed at least N days ago.
- **Group selection** (`groupSelection`)
  - Type: array
  - Default: []
  - Filter by specific tab groups.

## Insights

- **Analytics enabled** (`analyticsEnabled`)
  - Type: boolean
  - Default: true
  - Enable local analytics counters and snapshots.

## Manual cleanup

- **Include pinned (manual)** (`duplicatesIncludePinned`)
  - Type: boolean
  - Default: false
  - Include pinned tabs in manual duplicate scans.

## Memory

- **Hibernate trigger — mild** (`hibernateMemoryThresholdMedium`)
  - Type: number
  - Default: 60
  - System memory used % at which Smart Hibernate begins discarding a few idle tabs per cycle. Lower values trim Chrome earlier, before the rest of the system feels pressure.
- **Hibernate trigger — high** (`hibernateMemoryThresholdHigh`)
  - Type: number
  - Default: 75
  - Memory used % at which Smart Hibernate increases discard count per cycle.
- **Hibernate trigger — critical** (`hibernateMemoryThresholdCritical`)
  - Type: number
  - Default: 90
  - Memory used % at which Smart Hibernate discards aggressively (up to 10 tabs per cycle).
- **Hibernate age aggression** (`hibernateAgeWeight`)
  - Type: number
  - Default: 15
  - Weight applied to logarithmic tab age in the hibernation score. Higher values prioritise old tabs more strongly when picking what to discard.
- **Hibernate per-window fair share** (`hibernatePerWindowStratify`)
  - Type: boolean
  - Default: true
  - When enabled, discards are picked round-robin across windows so a research-heavy window cannot starve a work-heavy window.
- **Hibernate adaptive percent** (`hibernateAdaptivePercent`)
  - Type: number
  - Default: 10
  - Per-cycle discard count is scaled with the candidate population: ceil(candidates × this% × levelMultiplier), where levelMultiplier is 0.5 / 1 / 2 at medium / high / critical pressure. Floors at the per-level baseline (2 / 5 / 10) and caps at (10 / 25 / 50).
- **Hibernate per-domain weights** (`hibernateDomainWeights`)
  - Type: object
  - Default: {}
  - Object mapping `hostname → score offset`. Negative values keep domains alive longer; positive values accelerate eviction. Edited as one entry per line in the Settings UI.
- **Notify on hibernation cycle** (`hibernateNotifyOnCycle`)
  - Type: boolean
  - Default: false
  - Show a Chrome notification each time a high or critical-pressure hibernation cycle frees tabs. Off by default; turn on if you want explicit feedback that Smart Hibernate is doing its job.

## Sessions

- **Snooze duration** (`snoozeDefaultHours`)
  - Type: number
  - Default: 24
  - Default snooze duration in hours.

## Storage

- **Cross-device settings sync** (`featureSettingsSync`)
  - Type: boolean
  - Default: false
  - Opt-in. Mirrors non-identifying preferences to chrome.storage.sync so they follow your Google account across Chrome profiles. Domain budgets and hibernation domain weights are never synced. Turning it off removes the synced copy.

