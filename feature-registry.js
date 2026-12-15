const FEATURE_REGISTRY = [
  {
    id: "dashboard-overview",
    name: "Dashboard Overview",
    description: "Central view to browse groups, domains, and tabs with fast actions.",
    category: "Core",
    status: "stable",
    tags: ["dashboard", "overview", "tabs"],
    ui: ["dashboard.html"]
  },
  {
    id: "group-domain-view",
    name: "Groups → Domains → Tabs",
    description: "Hierarchical view that respects tab groups while organizing by domain.",
    category: "Organization",
    status: "stable",
    tags: ["groups", "domains", "sorting"],
    ui: ["dashboard.html"],
    settings: ["viewMode", "collapseSubdomains", "sortMode", "minTabs"]
  },
  {
    id: "domain-view",
    name: "Domain-only View",
    description: "See domains across all groups or windows in a single list.",
    category: "Organization",
    status: "stable",
    tags: ["domains", "sorting"],
    ui: ["dashboard.html"],
    settings: ["viewMode", "collapseSubdomains", "sortMode"]
  },
  {
    id: "filters-search",
    name: "Search + Filters",
    description: "Filter by pinned status, age, group selection, and search terms.",
    category: "Navigation",
    status: "stable",
    tags: ["search", "filters", "pinned"],
    ui: ["dashboard.html"],
    settings: ["filterPinned", "filterAgeDays", "groupSelection"]
  },
  {
    id: "manual-close",
    name: "Manual Close Actions",
    description: "Close individual tabs, domains, or groups from the dashboard.",
    category: "Cleanup",
    status: "stable",
    tags: ["close", "undo"],
    ui: ["dashboard.html"]
  },
  {
    id: "manual-grouping",
    name: "Manual Tab Grouping",
    description: "Add a tab to an existing group or create a new group from the dashboard.",
    category: "Organization",
    status: "stable",
    tags: ["groups", "manual", "dashboard"],
    ui: ["dashboard.html"]
  },
  {
    id: "sessions",
    name: "Sessions",
    description: "Save and restore windows with groups and pinned tabs preserved.",
    category: "Sessions",
    status: "stable",
    tags: ["save", "restore"],
    ui: ["settings.html", "dashboard.html"]
  },
  {
    id: "duplicates-manual",
    name: "Duplicate Cleaner (Manual)",
    description: "Find duplicate URLs and close newest or oldest duplicates on demand.",
    category: "Cleanup",
    status: "stable",
    tags: ["duplicates", "manual"],
    ui: ["settings.html"],
    settings: ["duplicatesIncludePinned", "duplicatesMatchMode"]
  },
  {
    id: "focus-existing",
    name: "Focus Existing Tab",
    description: "Focus an existing tab instead of keeping the new duplicate tab.",
    category: "Automation",
    status: "stable",
    tags: ["automation", "duplicates"],
    ui: ["settings.html"],
    settings: ["focusExistingEnabled", "focusExistingMatchMode", "focusExistingIncludePinned"]
  },
  {
    id: "duplicates-auto",
    name: "Auto-close Duplicates",
    description: "Close a tab automatically when navigating to an already-open URL.",
    category: "Automation",
    status: "stable",
    tags: ["automation", "duplicates"],
    ui: ["settings.html"],
    settings: ["duplicatesAutoCloseEnabled", "duplicatesMatchMode", "duplicatesAutoCloseIncludePinned"]
  },
  {
    id: "old-tabs-group",
    name: "Old Tabs Group",
    description: "Move inactive tabs into a dedicated group and optionally collapse or discard them.",
    category: "Automation",
    status: "stable",
    tags: ["automation", "groups", "memory"],
    ui: ["settings.html"],
    settings: [
      "oldTabsEnabled",
      "oldTabsDays",
      "oldTabsGroupTitle",
      "oldTabsGroupColor",
      "oldTabsCollapse",
      "oldTabsDiscard",
      "oldTabsIncludePinned"
    ]
  },
  {
    id: "close-old-tabs",
    name: "Auto-close Old Tabs",
    description: "Close tabs that have not been accessed in N days.",
    category: "Automation",
    status: "stable",
    tags: ["automation", "cleanup"],
    ui: ["settings.html"],
    settings: ["closeOldTabsEnabled", "closeOldTabsDays", "closeOldTabsIncludePinned", "closeOldTabsExcludeDomains"]
  },
  {
    id: "auto-group-rules",
    name: "Auto Group Rules",
    description: "Auto-group tabs by domain/path into named groups.",
    category: "Automation",
    status: "stable",
    tags: ["automation", "groups"],
    ui: ["settings.html"],
    settings: ["autoGroupEnabled", "autoGroupRules"]
  },
  {
    id: "snooze",
    name: "Snooze Tabs",
    description: "Temporarily close tabs and restore them later.",
    category: "Sessions",
    status: "stable",
    tags: ["snooze", "restore"],
    ui: ["settings.html"],
    settings: ["snoozeDefaultHours"]
  },
  {
    id: "analytics",
    name: "Analytics",
    description: "Local-only insights, counters, and snapshots of tab activity.",
    category: "Insights",
    status: "stable",
    tags: ["analytics", "local"],
    ui: ["analytics.html", "settings.html"],
    settings: ["analyticsEnabled"]
  },
  {
    id: "achievements",
    name: "Achievements",
    description: "Unlock milestones based on your browsing stats and tab habits.",
    category: "Insights",
    status: "stable",
    tags: ["achievements", "milestones", "local"],
    ui: ["achievements.html"]
  },
  {
    id: "export-import",
    name: "Export / Import",
    description: "Export and import local data as JSON.",
    category: "Privacy",
    status: "stable",
    tags: ["export", "import"],
    ui: ["settings.html"]
  },
  {
    id: "keyboard-shortcuts",
    name: "Keyboard Shortcuts",
    description: "Cmd/Ctrl shortcuts for close-duplicates, snooze, dashboard, reading queue.",
    category: "Power User",
    status: "stable",
    tags: ["shortcuts", "keyboard"],
    settingsKey: "featureKeyboardShortcuts",
    toggleable: true,
    tier: "core"
  },
  {
    id: "omnibox-search",
    name: "Omnibox Tab Search",
    description: "Type 'tr' in the address bar then search open tabs by title or URL.",
    category: "Power User",
    status: "stable",
    tags: ["omnibox", "search"],
    settingsKey: "featureOmniboxSearch",
    toggleable: true,
    tier: "core"
  },
  {
    id: "domain-budget",
    name: "Domain Budget",
    description: "Set a max number of tabs per domain. Oldest tabs auto-close when exceeded.",
    category: "Automation",
    status: "stable",
    tags: ["budget", "domain", "limit"],
    settingsKey: "featureDomainBudget",
    toggleable: true,
    tier: "power",
    ui: ["settings.html"]
  },
  {
    id: "reading-queue",
    name: "Reading Queue",
    description: "Right-click any tab to add it to a local reading queue for later.",
    category: "Productivity",
    status: "stable",
    tags: ["reading", "queue", "later"],
    settingsKey: "featureReadingQueue",
    toggleable: true,
    tier: "core",
    ui: ["popup.html"]
  },
  {
    id: "closed-history",
    name: "Closed Tab History",
    description: "Track recently closed tabs, including tabs closed by automations (old-tab cleanup, duplicates, domain budgets), and quickly restore them. Incognito tabs are never recorded.",
    category: "Sessions",
    status: "stable",
    tags: ["closed", "history", "restore"],
    settingsKey: "featureClosedHistory",
    toggleable: true,
    tier: "core"
  },
  {
    id: "activity-log",
    name: "Activity Log",
    description: "Timestamped log of tab events: open, close, group, snooze, discard.",
    category: "Insights",
    status: "stable",
    tags: ["activity", "log", "events"],
    settingsKey: "featureActivityLog",
    toggleable: true,
    tier: "power",
    ui: ["activity.html"]
  },
  {
    id: "pinned-guardian",
    name: "Pinned Tab Guardian",
    description: "Detect accidental unpins and automatically re-pin the tab.",
    category: "Protection",
    status: "stable",
    tags: ["pinned", "guardian", "protect"],
    settingsKey: "featurePinnedGuardian",
    toggleable: true,
    tier: "power"
  },
  {
    id: "regex-auto-group",
    name: "Regex Auto-Group",
    description: "Use regex patterns in auto-group rules for flexible URL matching.",
    category: "Automation",
    status: "stable",
    tags: ["regex", "groups", "rules"],
    settingsKey: "featureRegexAutoGroup",
    toggleable: true,
    tier: "power",
    ui: ["settings.html"]
  },
  {
    id: "heatmap",
    name: "Tab Heatmap",
    description: "Visual 7×24 heatmap of tab activity by day and hour.",
    category: "Insights",
    status: "stable",
    tags: ["heatmap", "analytics", "visual"],
    settingsKey: "featureHeatmap",
    toggleable: true,
    tier: "power",
    ui: ["analytics.html"]
  },
  {
    id: "smart-suggestions",
    name: "Smart Suggestions",
    description: "Actionable suggestions to close stale tabs, group similar domains, etc.",
    category: "Insights",
    status: "stable",
    tags: ["suggestions", "smart", "cleanup"],
    settingsKey: "featureSmartSuggestions",
    toggleable: true,
    tier: "power",
    ui: ["dashboard.html"]
  },
  {
    id: "discard-manager",
    name: "Discard Manager",
    description: "Bulk discard or undiscard tabs to free memory.",
    category: "Memory",
    status: "stable",
    tags: ["discard", "memory", "performance"],
    settingsKey: "featureDiscardManager",
    toggleable: true,
    tier: "core",
    ui: ["dashboard.html"]
  },
  {
    id: "dependency-graph",
    name: "Dependency Graph",
    description: "Track parent→child navigation chains between tabs.",
    category: "Insights",
    status: "experimental",
    tags: ["dependency", "graph", "navigation"],
    settingsKey: "featureDependencyGraph",
    toggleable: true,
    tier: "cutting-edge"
  },
  {
    id: "workspaces",
    name: "Workspace Profiles",
    description: "Save and restore named sets of tabs as workspace profiles.",
    category: "Sessions",
    status: "stable",
    tags: ["workspace", "profile", "save"],
    settingsKey: "featureWorkspaces",
    toggleable: true,
    tier: "power",
    ui: ["dashboard.html"]
  },
  {
    id: "window-profiles",
    name: "Window Profiles",
    description: "Save and restore window positions and sizes.",
    category: "Sessions",
    status: "experimental",
    tags: ["window", "profile", "layout"],
    settingsKey: "featureWindowProfiles",
    toggleable: true,
    tier: "cutting-edge"
  },
  {
    id: "predictive-preload",
    name: "Predictive Preload",
    description: "Pre-render frequently visited pages using Speculation Rules API. Enabling it asks Chrome for broad host access (permission prompt). Only pages on the same site as the current tab are preloaded.",
    category: "Insights",
    status: "experimental",
    tags: ["predictive", "preload", "patterns", "performance"],
    settingsKey: "featurePredictivePreload",
    toggleable: true,
    tier: "cutting-edge",
    ui: ["popup.html", "settings.html"],
    settings: ["preloadMinConfidence", "preloadMaxUrls"]
  },
  {
    id: "ai-clustering",
    name: "AI Tab Clustering",
    description: "Use on-device AI to cluster tabs by topic (requires Chrome AI APIs).",
    category: "Insights",
    status: "experimental",
    tags: ["ai", "clustering", "topics"],
    settingsKey: "featureAiClustering",
    toggleable: true,
    tier: "cutting-edge",
    ui: ["dashboard.html"]
  },
  {
    id: "tab-summaries",
    name: "Tab Summaries",
    description: "Generate content summaries for each tab using the on-device Summarizer API. Enabling it asks Chrome for host access (permission prompt) so page text can be read locally.",
    category: "Insights",
    status: "experimental",
    tags: ["ai", "summary"],
    settingsKey: "featureTabSummaries",
    toggleable: true,
    tier: "cutting-edge",
    ui: ["dashboard.html"]
  },
  {
    id: "language-detection",
    name: "Language Detection",
    description: "Detect tab language and filter tabs by language.",
    category: "Insights",
    status: "experimental",
    tags: ["ai", "language"],
    settingsKey: "featureLanguageDetection",
    toggleable: true,
    tier: "cutting-edge",
    ui: ["dashboard.html"]
  },
  {
    id: "split-view",
    name: "Split View",
    description: "Track and remember split view tab pairs in Chrome.",
    category: "Productivity",
    status: "experimental",
    tags: ["split_view", "window"],
    settingsKey: "featureSplitView",
    toggleable: true,
    tier: "cutting-edge",
    ui: ["dashboard.html"]
  },
  {
    id: "close-localhost-and-ip",
    name: "Close localhost / IP tabs",
    description: "One-click cleanup that closes every tab whose hostname is `localhost`, an IP literal (IPv4 or IPv6), or ends in `.local` (mDNS). Pinned tabs are always preserved. Useful after a long dev / debugging session. Reachable from both the dashboard and the toolbar popup.",
    category: "Cleanup",
    status: "stable",
    tags: ["dev", "cleanup", "localhost"],
    toggleable: false,
    tier: "core",
    ui: ["dashboard.html", "popup.html"]
  },
  {
    id: "dashboard-search",
    name: "Dashboard search (⌘K / Ctrl+K)",
    description: "Plain-text fuzzy search across every open tab's title, URL, and group name. Tokens are AND-matched (every typed word must appear somewhere); arrow keys navigate, Enter activates the focused tab. No AI, no network — pure local filtering.",
    category: "Navigation",
    status: "stable",
    tags: ["search", "navigation", "keyboard"],
    toggleable: false,
    tier: "core",
    ui: ["dashboard.html"]
  },
  {
    id: "settings-backup",
    name: "Settings export / import",
    description: "Export every Tabula Rasa setting (and stored data) as JSON to the clipboard, or import a previously-exported snapshot. Useful for moving config between profiles or sharing tuned domain weights with a teammate.",
    category: "Storage",
    status: "stable",
    tags: ["backup", "config", "portability"],
    toggleable: false,
    tier: "core",
    ui: ["settings.html"]
  },
  {
    id: "tab-tags-and-notes",
    name: "Tab tags & notes",
    description: "Per-URL tags and free-form notes on every tab in the dashboard. Tags appear as inline chips (click to filter, × to remove); notes open a sticky-note style textarea below the row. Saved per-URL (not per-tab-id), so re-opening the same page from history restores annotations. Tags also surface in a toolbar filter strip with usage counts.",
    category: "Organisation",
    status: "stable",
    tags: ["tags", "notes", "annotations"],
    toggleable: false,
    tier: "core",
    ui: ["dashboard.html"]
  },
  {
    id: "settings-cross-device-sync",
    name: "Cross-device settings sync",
    description: "Opt-in (off by default). When enabled, portable preferences (feature toggles, hibernation tuning, language, theme, view mode) roam through chrome.storage.sync to Chrome profiles signed into the same Google account. Never synced: domain-identifying settings (domain budgets, hibernation domain weights), closed-tab history, snoozes, sessions, workspaces, analytics. Turning it off clears what the extension wrote to sync. Conflicts use Chrome's last-write-wins.",
    category: "Storage",
    status: "stable",
    tags: ["sync", "portability", "preferences"],
    settingsKey: "featureSettingsSync",
    toggleable: true,
    tier: "core",
    ui: ["settings.html"]
  },
  {
    id: "smart-hibernate",
    name: "Smart Hibernate",
    description: "Auto-discard inactive tabs across three configurable memory-pressure thresholds (mild/high/critical), with logarithmic age weighting, per-domain score offsets, per-window fair-share stratification, adaptive count scaling with candidate population, and a refusal-reason histogram in Analytics.",
    category: "Memory",
    status: "experimental",
    tags: ["hibernate", "memory", "performance"],
    settingsKey: "featureSmartHibernate",
    toggleable: true,
    tier: "cutting-edge",
    ui: ["settings.html", "analytics.html"]
  },
  {
    id: "ai-naming",
    name: "AI Group Naming",
    description: "Auto-generate group names using on-device AI.",
    category: "Insights",
    status: "experimental",
    tags: ["ai", "naming", "groups"],
    settingsKey: "featureAiNaming",
    toggleable: true,
    tier: "cutting-edge",
    ui: ["dashboard.html"]
  },
  {
    id: "ai-search",
    name: "AI Semantic Search",
    description: "Search tabs by meaning using on-device AI.",
    category: "Insights",
    status: "experimental",
    tags: ["ai", "semantic", "search"],
    settingsKey: "featureAiSearch",
    toggleable: true,
    tier: "cutting-edge",
    ui: ["dashboard.html"]
  }
];

const SETTINGS_DOCS = [
  {
    key: "scope",
    label: "Scope",
    description: "Choose whether the dashboard shows all windows or just the current window.",
    type: "enum",
    defaultValue: "all",
    category: "Dashboard"
  },
  {
    key: "viewMode",
    label: "View mode",
    description: "Controls layout: groups → domains, groups only, domains only, or flat.",
    type: "enum",
    defaultValue: "group-domain",
    category: "Dashboard"
  },
  {
    key: "sortMode",
    label: "Sort mode",
    description: "Sort by last access or alphabetically.",
    type: "enum",
    defaultValue: "lastAccessAsc",
    category: "Dashboard"
  },
  {
    key: "collapseSubdomains",
    label: "Collapse subdomains",
    description: "Group mail.example.com and docs.example.com into example.com.",
    type: "boolean",
    defaultValue: false,
    category: "Dashboard"
  },
  {
    key: "minTabs",
    label: "Min tabs",
    description: "Hide buckets with fewer than this many tabs.",
    type: "number",
    defaultValue: 1,
    category: "Dashboard"
  },
  {
    key: "filterPinned",
    label: "Pinned filter",
    description: "Show only pinned, only unpinned, or all.",
    type: "enum",
    defaultValue: "all",
    category: "Dashboard"
  },
  {
    key: "filterAgeDays",
    label: "Age filter",
    description: "Show only tabs last accessed at least N days ago.",
    type: "number",
    defaultValue: 0,
    category: "Dashboard"
  },
  {
    key: "groupSelection",
    label: "Group selection",
    description: "Filter by specific tab groups.",
    type: "array",
    defaultValue: [],
    category: "Dashboard"
  },
  {
    key: "focusExistingEnabled",
    label: "Focus existing tab",
    description: "When a duplicate opens, focus the existing tab.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "focusExistingMatchMode",
    label: "Focus match mode",
    description: "How to normalize URLs when matching duplicates.",
    type: "enum",
    defaultValue: "ignoreTracking",
    category: "Automation"
  },
  {
    key: "focusExistingIncludePinned",
    label: "Focus include pinned",
    description: "Allow pinned duplicates to be closed.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "duplicatesAutoCloseEnabled",
    label: "Auto-close duplicates",
    description: "Automatically close a tab when navigating to an already-open URL.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "duplicatesMatchMode",
    label: "Duplicate match mode",
    description: "Normalize URLs to detect duplicates.",
    type: "enum",
    defaultValue: "ignoreTracking",
    category: "Automation"
  },
  {
    key: "duplicatesAutoCloseIncludePinned",
    label: "Auto-close include pinned",
    description: "Allow pinned duplicates to be closed automatically.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "duplicatesIncludePinned",
    label: "Include pinned (manual)",
    description: "Include pinned tabs in manual duplicate scans.",
    type: "boolean",
    defaultValue: false,
    category: "Manual cleanup"
  },
  {
    key: "snoozeDefaultHours",
    label: "Snooze duration",
    description: "Default snooze duration in hours.",
    type: "number",
    defaultValue: 24,
    category: "Sessions"
  },
  {
    key: "oldTabsEnabled",
    label: "Old tabs group enabled",
    description: "Move inactive tabs into a dedicated group.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "oldTabsDays",
    label: "Old tabs days",
    description: "Move tabs after N days of inactivity.",
    type: "number",
    defaultValue: 2,
    category: "Automation"
  },
  {
    key: "oldTabsGroupTitle",
    label: "Old tabs group name",
    description: "Title of the old tabs group.",
    type: "string",
    defaultValue: "Old tabs",
    category: "Automation"
  },
  {
    key: "oldTabsGroupColor",
    label: "Old tabs group color",
    description: "Color of the old tabs group.",
    type: "enum",
    defaultValue: "grey",
    category: "Automation"
  },
  {
    key: "oldTabsCollapse",
    label: "Collapse old tabs group",
    description: "Collapse the old tabs group after moving tabs.",
    type: "boolean",
    defaultValue: true,
    category: "Automation"
  },
  {
    key: "oldTabsDiscard",
    label: "Discard old tabs",
    description: "Discard tabs after moving to save memory.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "oldTabsIncludePinned",
    label: "Include pinned (old tabs)",
    description: "Allow pinned tabs to be moved into the old tabs group.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "closeOldTabsEnabled",
    label: "Auto-close old tabs",
    description: "Automatically close tabs older than N days.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "closeOldTabsDays",
    label: "Close after days",
    description: "Number of days before closing old tabs.",
    type: "number",
    defaultValue: 7,
    category: "Automation"
  },
  {
    key: "closeOldTabsIncludePinned",
    label: "Include pinned (close old)",
    description: "Allow pinned tabs to be closed automatically.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "closeOldTabsExcludeDomains",
    label: "Exclude domains",
    description: "Comma-separated list of domains never to auto-close.",
    type: "string",
    defaultValue: "",
    category: "Automation"
  },
  {
    key: "autoGroupEnabled",
    label: "Auto grouping enabled",
    description: "Enable auto-group rules for new navigations.",
    type: "boolean",
    defaultValue: false,
    category: "Automation"
  },
  {
    key: "autoGroupRules",
    label: "Auto group rules",
    description: "List of rules mapping domains/paths to groups.",
    type: "array",
    defaultValue: [],
    category: "Automation"
  },
  {
    key: "analyticsEnabled",
    label: "Analytics enabled",
    description: "Enable local analytics counters and snapshots.",
    type: "boolean",
    defaultValue: true,
    category: "Insights"
  },
  {
    key: "achievementsDateStyle",
    label: "Achievement date display",
    description: "Show achievement unlock time as relative or absolute.",
    type: "enum",
    defaultValue: "relative",
    category: "Appearance"
  },
  {
    key: "achievementsDateFormat",
    label: "Achievement date format",
    description: "Date format used for absolute achievement timestamps.",
    type: "enum",
    defaultValue: "locale",
    category: "Appearance"
  },
  {
    key: "achievementsDateClock",
    label: "Achievement time format",
    description: "Choose 12-hour or 24-hour clock for achievement timestamps.",
    type: "enum",
    defaultValue: "24h",
    category: "Appearance"
  },
  {
    key: "hibernateMemoryThresholdMedium",
    label: "Hibernate trigger — mild",
    description: "System memory used % at which Smart Hibernate begins discarding a few idle tabs per cycle. Lower values trim Chrome earlier, before the rest of the system feels pressure.",
    type: "number",
    defaultValue: 60,
    category: "Memory"
  },
  {
    key: "hibernateMemoryThresholdHigh",
    label: "Hibernate trigger — high",
    description: "Memory used % at which Smart Hibernate increases discard count per cycle.",
    type: "number",
    defaultValue: 75,
    category: "Memory"
  },
  {
    key: "hibernateMemoryThresholdCritical",
    label: "Hibernate trigger — critical",
    description: "Memory used % at which Smart Hibernate discards aggressively (up to 10 tabs per cycle).",
    type: "number",
    defaultValue: 90,
    category: "Memory"
  },
  {
    key: "hibernateAgeWeight",
    label: "Hibernate age aggression",
    description: "Weight applied to logarithmic tab age in the hibernation score. Higher values prioritise old tabs more strongly when picking what to discard.",
    type: "number",
    defaultValue: 15,
    category: "Memory"
  },
  {
    key: "hibernatePerWindowStratify",
    label: "Hibernate per-window fair share",
    description: "When enabled, discards are picked round-robin across windows so a research-heavy window cannot starve a work-heavy window.",
    type: "boolean",
    defaultValue: true,
    category: "Memory"
  },
  {
    key: "hibernateAdaptivePercent",
    label: "Hibernate adaptive percent",
    description: "Per-cycle discard count is scaled with the candidate population: ceil(candidates × this% × levelMultiplier), where levelMultiplier is 0.5 / 1 / 2 at medium / high / critical pressure. Floors at the per-level baseline (2 / 5 / 10) and caps at (10 / 25 / 50).",
    type: "number",
    defaultValue: 10,
    category: "Memory"
  },
  {
    key: "hibernateDomainWeights",
    label: "Hibernate per-domain weights",
    description: "Object mapping `hostname → score offset`. Negative values keep domains alive longer; positive values accelerate eviction. Edited as one entry per line in the Settings UI.",
    type: "object",
    defaultValue: {},
    category: "Memory"
  },
  {
    key: "featureSettingsSync",
    label: "Cross-device settings sync",
    description: "Opt-in. Mirrors non-identifying preferences to chrome.storage.sync so they follow your Google account across Chrome profiles. Domain budgets and hibernation domain weights are never synced. Turning it off removes the synced copy.",
    type: "boolean",
    defaultValue: false,
    category: "Storage"
  },
  {
    key: "hibernateNotifyOnCycle",
    label: "Notify on hibernation cycle",
    description: "Show a Chrome notification each time a high or critical-pressure hibernation cycle frees tabs. Off by default; turn on if you want explicit feedback that Smart Hibernate is doing its job.",
    type: "boolean",
    defaultValue: false,
    category: "Memory"
  }
];

if (typeof window !== "undefined") {
  window.FEATURE_REGISTRY = FEATURE_REGISTRY;
  window.SETTINGS_DOCS = SETTINGS_DOCS;
}

if (typeof self !== "undefined") {
  self.FEATURE_REGISTRY = FEATURE_REGISTRY;
  self.SETTINGS_DOCS = SETTINGS_DOCS;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { FEATURE_REGISTRY, SETTINGS_DOCS };
}
