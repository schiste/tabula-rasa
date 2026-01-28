const ACHIEVEMENT_TARGETS = {
  tabGremlin: 7,
  hydra: 50,
  twoDigitTorment: 11,
  greatWall: 99,
  domainHopper: 25,
  hyperlinkHoarder: 200,
  groupTherapy: 12,
  allMyFriends: 6,
  eeeeeconomist: 500,
  vowelVortex: 1000,
  consonantCrunch: 1500,
  titleBoss: 120,
  emojiWrangler: 10,
  nightOwl: 20,
  sunriseSurfer: 10,
  weekendWarrior: 30,
  procrastinationStation: 15,
  ancientRelicDays: 90,
  pinnedParade: 5,
  bookmarkImpersonator: 8,
  queueQueen: 20,
  serialSnoozer: 10,
  resurrectionist: 10,
  tabSurgeon: 20,
  duplicateSlayer: 50,
  archivist: 10,
  roadsToGoogle: 10,
  rabbitHole: 12,
  tabcepticon: 3,
  spaceCadet: 5,
  jediCouncil: 5,
  fantasyRealm: 5,
  sportsFanatic: 8,
  recipeRiot: 6,
  officeHours: 10,
  inboxZero: 10
};

const ACHIEVEMENTS = [
  {
    id: "tab-gremlin",
    nameKey: "achievement_tab_gremlin_name",
    descriptionKey: "achievement_tab_gremlin_description",
    name: "Tab Gremlin",
    description: "Open $1 tabs in the last 7 minutes.",
    target: ACHIEVEMENT_TARGETS.tabGremlin,
    getCurrent: (stats) => stats.recentTabs
  },
  {
    id: "hydra",
    nameKey: "achievement_hydra_name",
    descriptionKey: "achievement_hydra_description",
    name: "Hydra",
    description: "Reach $1 open tabs.",
    target: ACHIEVEMENT_TARGETS.hydra,
    getCurrent: (stats) => stats.totalTabs
  },
  {
    id: "two-digit-torment",
    nameKey: "achievement_two_digit_torment_name",
    descriptionKey: "achievement_two_digit_torment_description",
    name: "Two-Digit Torment",
    description: "Pin $1 tabs.",
    target: ACHIEVEMENT_TARGETS.twoDigitTorment,
    getCurrent: (stats) => stats.pinnedTabs
  },
  {
    id: "great-wall",
    nameKey: "achievement_great_wall_name",
    descriptionKey: "achievement_great_wall_description",
    name: "The Great Wall of Tabs",
    description: "Reach $1 open tabs.",
    target: ACHIEVEMENT_TARGETS.greatWall,
    getCurrent: (stats) => stats.totalTabs
  },
  {
    id: "domain-hopper",
    nameKey: "achievement_domain_hopper_name",
    descriptionKey: "achievement_domain_hopper_description",
    name: "Domain Hopper",
    description: "Visit $1 unique domains.",
    target: ACHIEVEMENT_TARGETS.domainHopper,
    getCurrent: (stats) => stats.uniqueDomains
  },
  {
    id: "hyperlink-hoarder",
    nameKey: "achievement_hyperlink_hoarder_name",
    descriptionKey: "achievement_hyperlink_hoarder_description",
    name: "Hyperlink Hoarder",
    description: "Visit $1 unique domains.",
    target: ACHIEVEMENT_TARGETS.hyperlinkHoarder,
    getCurrent: (stats) => stats.uniqueDomains
  },
  {
    id: "group-therapy",
    nameKey: "achievement_group_therapy_name",
    descriptionKey: "achievement_group_therapy_description",
    name: "Group Therapy",
    description: "Have $1 grouped tabs.",
    target: ACHIEVEMENT_TARGETS.groupTherapy,
    getCurrent: (stats) => stats.groupedTabs
  },
  {
    id: "all-my-friends",
    nameKey: "achievement_all_my_friends_name",
    descriptionKey: "achievement_all_my_friends_description",
    name: "All My Friends Are Tabs",
    description: "Have $1 tab groups open.",
    target: ACHIEVEMENT_TARGETS.allMyFriends,
    getCurrent: (stats) => stats.groupCount
  },
  {
    id: "unicorn",
    nameKey: "achievement_unicorn_name",
    descriptionKey: "achievement_unicorn_description",
    name: "Unicorn",
    description: "Only one tab left open.",
    target: 1,
    getCurrent: (stats) => (stats.totalTabs === 1 ? 1 : 0)
  },
  {
    id: "minimalist",
    nameKey: "achievement_minimalist_name",
    descriptionKey: "achievement_minimalist_description",
    name: "Minimalist",
    description: "Stay at 3 tabs or fewer for 24 hours.",
    target: 24,
    getProgress: (stats, state) => {
      const now = Date.now();
      const meta = (state && state.meta) || {};
      const since = meta.minimalistSince || null;
      if (stats.totalTabs > 3 || !since) return { current: 0, target: 24 };
      const hours = Math.floor((now - since) / 3600000);
      return { current: Math.min(hours, 24), target: 24 };
    },
    evaluate: (stats, state) => {
      const now = Date.now();
      const meta = { ...(state.meta || {}) };
      if (stats.totalTabs <= 3) {
        if (!meta.minimalistSince) meta.minimalistSince = now;
        const hours = Math.floor((now - meta.minimalistSince) / 3600000);
        return { current: Math.min(hours, 24), target: 24, unlocked: hours >= 24, meta };
      }
      if (meta.minimalistSince) delete meta.minimalistSince;
      return { current: 0, target: 24, unlocked: false, meta };
    }
  },
  {
    id: "eeeeeeconomist",
    nameKey: "achievement_eeeeeeconomist_name",
    descriptionKey: "achievement_eeeeeeconomist_description",
    name: "The Eeeeeconomist",
    description: "Reach $1 letter \"e\" across tab titles.",
    target: ACHIEVEMENT_TARGETS.eeeeeconomist,
    getCurrent: (stats) => stats.letterCounts.e || 0
  },
  {
    id: "vowel-vortex",
    nameKey: "achievement_vowel_vortex_name",
    descriptionKey: "achievement_vowel_vortex_description",
    name: "Vowel Vortex",
    description: "Reach $1 vowels across tab titles.",
    target: ACHIEVEMENT_TARGETS.vowelVortex,
    getCurrent: (stats) => stats.vowelCount
  },
  {
    id: "consonant-crunch",
    nameKey: "achievement_consonant_crunch_name",
    descriptionKey: "achievement_consonant_crunch_description",
    name: "Consonant Crunch",
    description: "Reach $1 consonants across tab titles.",
    target: ACHIEVEMENT_TARGETS.consonantCrunch,
    getCurrent: (stats) => stats.consonantCount
  },
  {
    id: "title-boss",
    nameKey: "achievement_title_boss_name",
    descriptionKey: "achievement_title_boss_description",
    name: "Title Boss",
    description: "Find a tab title with $1+ characters.",
    target: ACHIEVEMENT_TARGETS.titleBoss,
    getCurrent: (stats) => stats.longestTitleLength
  },
  {
    id: "micro-title",
    nameKey: "achievement_micro_title_name",
    descriptionKey: "achievement_micro_title_description",
    name: "Micro-Title",
    description: "Have a tab title with 3 or fewer characters.",
    target: 1,
    getCurrent: (stats) => (stats.shortestTitleLength <= 3 ? 1 : 0)
  },
  {
    id: "emoji-wrangler",
    nameKey: "achievement_emoji_wrangler_name",
    descriptionKey: "achievement_emoji_wrangler_description",
    name: "Emoji Wrangler",
    description: "Open $1 tabs with emoji in the title.",
    target: ACHIEVEMENT_TARGETS.emojiWrangler,
    getCurrent: (stats) => stats.emojiTitles
  },
  {
    id: "night-owl",
    nameKey: "achievement_night_owl_name",
    descriptionKey: "achievement_night_owl_description",
    name: "Night Owl",
    description: "Have $1 tabs accessed between 12am–4am.",
    target: ACHIEVEMENT_TARGETS.nightOwl,
    getCurrent: (stats) => stats.nightOwlTabs
  },
  {
    id: "sunrise-surfer",
    nameKey: "achievement_sunrise_surfer_name",
    descriptionKey: "achievement_sunrise_surfer_description",
    name: "Sunrise Surfer",
    description: "Have $1 tabs accessed between 5am–7am.",
    target: ACHIEVEMENT_TARGETS.sunriseSurfer,
    getCurrent: (stats) => stats.sunriseTabs
  },
  {
    id: "weekend-warrior",
    nameKey: "achievement_weekend_warrior_name",
    descriptionKey: "achievement_weekend_warrior_description",
    name: "Weekend Warrior",
    description: "Have $1 tabs accessed on weekends.",
    target: ACHIEVEMENT_TARGETS.weekendWarrior,
    getCurrent: (stats) => stats.weekendTabs
  },
  {
    id: "procrastination-station",
    nameKey: "achievement_procrastination_station_name",
    descriptionKey: "achievement_procrastination_station_description",
    name: "Procrastination Station",
    description: "Keep $1 tabs older than 7 days.",
    target: ACHIEVEMENT_TARGETS.procrastinationStation,
    getCurrent: (stats) => stats.oldTabs7Days
  },
  {
    id: "ancient-relic",
    nameKey: "achievement_ancient_relic_name",
    descriptionKey: "achievement_ancient_relic_description",
    name: "Ancient Relic",
    description: "Have a tab older than $1 days.",
    target: ACHIEVEMENT_TARGETS.ancientRelicDays,
    getCurrent: (stats) => stats.oldestTabAgeDays
  },
  {
    id: "pinned-parade",
    nameKey: "achievement_pinned_parade_name",
    descriptionKey: "achievement_pinned_parade_description",
    name: "Pinned Parade",
    description: "Keep $1 pinned tabs in a single window.",
    target: ACHIEVEMENT_TARGETS.pinnedParade,
    getCurrent: (stats) => stats.maxPinnedInWindow
  },
  {
    id: "bookmark-impersonator",
    nameKey: "achievement_bookmark_impersonator_name",
    descriptionKey: "achievement_bookmark_impersonator_description",
    name: "Bookmark Impersonator",
    description: "Keep $1 pinned tabs in one group.",
    target: ACHIEVEMENT_TARGETS.bookmarkImpersonator,
    getCurrent: (stats) => stats.maxPinnedInGroup
  },
  {
    id: "split-view-cupid",
    nameKey: "achievement_split_view_cupid_name",
    descriptionKey: "achievement_split_view_cupid_description",
    name: "Split-View Cupid",
    description: "Group a Split View pair.",
    target: 1,
    getCurrent: (stats) => (stats.splitViewGrouped ? 1 : 0)
  },
  {
    id: "queue-queen",
    nameKey: "achievement_queue_queen_name",
    descriptionKey: "achievement_queue_queen_description",
    name: "Queue Queen/King",
    description: "Keep $1 items in Reading Queue.",
    target: ACHIEVEMENT_TARGETS.queueQueen,
    getCurrent: (stats) => stats.readingQueueCount
  },
  {
    id: "serial-snoozer",
    nameKey: "achievement_serial_snoozer_name",
    descriptionKey: "achievement_serial_snoozer_description",
    name: "Serial Snoozer",
    description: "Snooze $1 times.",
    target: ACHIEVEMENT_TARGETS.serialSnoozer,
    getCurrent: (stats) => stats.snoozedCount
  },
  {
    id: "resurrectionist",
    nameKey: "achievement_resurrectionist_name",
    descriptionKey: "achievement_resurrectionist_description",
    name: "Resurrectionist",
    description: "Restore $1 snoozed tabs.",
    target: ACHIEVEMENT_TARGETS.resurrectionist,
    getCurrent: (stats) => stats.snoozeRestoredCount
  },
  {
    id: "tab-surgeon",
    nameKey: "achievement_tab_surgeon_name",
    descriptionKey: "achievement_tab_surgeon_description",
    name: "Tab Surgeon",
    description: "Close $1 tabs within one minute.",
    target: ACHIEVEMENT_TARGETS.tabSurgeon,
    getCurrent: (stats) => stats.closedLastMinute
  },
  {
    id: "mercy-rule",
    nameKey: "achievement_mercy_rule_name",
    descriptionKey: "achievement_mercy_rule_description",
    name: "Mercy Rule",
    description: "Only close duplicates (no uniques).",
    target: 1,
    getCurrent: (stats) => (stats.duplicatesClosedTotal > 0 && stats.tabsClosedManual === 0 ? 1 : 0),
    evaluate: (stats, state) => {
      const unlocked = stats.duplicatesClosedTotal > 0 && stats.tabsClosedManual === 0;
      return { current: unlocked ? 1 : 0, target: 1, unlocked, meta: state.meta || {} };
    }
  },
  {
    id: "duplicate-slayer",
    nameKey: "achievement_duplicate_slayer_name",
    descriptionKey: "achievement_duplicate_slayer_description",
    name: "Duplicate Slayer",
    description: "Close $1 duplicate tabs.",
    target: ACHIEVEMENT_TARGETS.duplicateSlayer,
    getCurrent: (stats) => stats.duplicatesClosedTotal
  },
  {
    id: "archivist",
    nameKey: "achievement_archivist_name",
    descriptionKey: "achievement_archivist_description",
    name: "The Archivist",
    description: "Save $1 sessions.",
    target: ACHIEVEMENT_TARGETS.archivist,
    getCurrent: (stats) => stats.sessionsSaved
  },
  {
    id: "time-traveler",
    nameKey: "achievement_time_traveler_name",
    descriptionKey: "achievement_time_traveler_description",
    name: "Time Traveler",
    description: "Restore a session older than 30 days.",
    target: 1,
    getCurrent: (stats) => (stats.hasOldSession && stats.sessionsRestored > 0 ? 1 : 0)
  },
  {
    id: "all-roads-google",
    nameKey: "achievement_all_roads_google_name",
    descriptionKey: "achievement_all_roads_google_description",
    name: "All Roads Lead to Google",
    description: "Open $1 tabs on google.*",
    target: ACHIEVEMENT_TARGETS.roadsToGoogle,
    getCurrent: (stats) => stats.googleTabs
  },
  {
    id: "rabbit-hole",
    nameKey: "achievement_rabbit_hole_name",
    descriptionKey: "achievement_rabbit_hole_description",
    name: "Rabbit Hole",
    description: "Keep $1 tabs from the same domain.",
    target: ACHIEVEMENT_TARGETS.rabbitHole,
    getCurrent: (stats) => stats.maxDomainCount
  },
  {
    id: "tabcepticon",
    nameKey: "achievement_tabcepticon_name",
    descriptionKey: "achievement_tabcepticon_description",
    name: "Tabcepticon",
    description: "Open $1 tabs with \"tab\" in the title.",
    target: ACHIEVEMENT_TARGETS.tabcepticon,
    getCurrent: (stats) => stats.tabWordTabs
  },
  {
    id: "space-cadet",
    nameKey: "achievement_space_cadet_name",
    descriptionKey: "achievement_space_cadet_description",
    name: "Space Cadet",
    description: "Keep $1 Star Trek tabs open.",
    target: ACHIEVEMENT_TARGETS.spaceCadet,
    getCurrent: (stats) => stats.keywordCounts.starTrek
  },
  {
    id: "jedi-council",
    nameKey: "achievement_jedi_council_name",
    descriptionKey: "achievement_jedi_council_description",
    name: "Jedi Council",
    description: "Keep $1 Star Wars tabs open.",
    target: ACHIEVEMENT_TARGETS.jediCouncil,
    getCurrent: (stats) => stats.keywordCounts.starWars
  },
  {
    id: "fantasy-realm",
    nameKey: "achievement_fantasy_realm_name",
    descriptionKey: "achievement_fantasy_realm_description",
    name: "Fantasy Realm",
    description: "Keep $1 fantasy tabs open.",
    target: ACHIEVEMENT_TARGETS.fantasyRealm,
    getCurrent: (stats) => stats.keywordCounts.fantasy
  },
  {
    id: "sports-fanatic",
    nameKey: "achievement_sports_fanatic_name",
    descriptionKey: "achievement_sports_fanatic_description",
    name: "Sports Fanatic",
    description: "Keep $1 sports tabs open.",
    target: ACHIEVEMENT_TARGETS.sportsFanatic,
    getCurrent: (stats) => stats.keywordCounts.sports
  },
  {
    id: "recipe-riot",
    nameKey: "achievement_recipe_riot_name",
    descriptionKey: "achievement_recipe_riot_description",
    name: "Recipe Riot",
    description: "Keep $1 recipe tabs open.",
    target: ACHIEVEMENT_TARGETS.recipeRiot,
    getCurrent: (stats) => stats.keywordCounts.recipe
  },
  {
    id: "office-hours",
    nameKey: "achievement_office_hours_name",
    descriptionKey: "achievement_office_hours_description",
    name: "Office Hours",
    description: "Keep $1 office-doc tabs open.",
    target: ACHIEVEMENT_TARGETS.officeHours,
    getCurrent: (stats) => stats.keywordCounts.office
  },
  {
    id: "inbox-zero-myth",
    nameKey: "achievement_inbox_zero_name",
    descriptionKey: "achievement_inbox_zero_description",
    name: "Inbox Zero Myth",
    description: "Keep $1 inbox/mail tabs open.",
    target: ACHIEVEMENT_TARGETS.inboxZero,
    getCurrent: (stats) => stats.keywordCounts.inbox
  }
];

const KEYWORD_SETS = {
  starTrek: [
    "star trek",
    "trek",
    "starfleet",
    "klingon",
    "picard",
    "spock",
    "voyager",
    "deep space nine",
    "ds9",
    "next generation",
    "tng"
  ],
  starWars: [
    "star wars",
    "skywalker",
    "jedi",
    "sith",
    "lightsaber",
    "darth",
    "mandalorian",
    "tatooine",
    "the force",
    "clone wars"
  ],
  fantasy: [
    "wizard",
    "magic",
    "dragon",
    "sorcerer",
    "spellbook",
    "fantasy"
  ],
  sports: [
    "score",
    "vs",
    "match",
    "final",
    "playoffs"
  ],
  recipe: [
    "recipe",
    "cook",
    "bake",
    "ingredients",
    "kitchen"
  ],
  office: [
    "doc",
    "docs",
    "sheet",
    "sheets",
    "slides",
    "spreadsheet",
    "presentation"
  ],
  inbox: [
    "inbox",
    "mail",
    "gmail",
    "outlook"
  ]
};

function isWebUrlLocal(url) {
  if (typeof isWebUrl === "function") return isWebUrl(url);
  return url && (url.startsWith("http://") || url.startsWith("https://"));
}

function getDomainLocal(url) {
  if (typeof getDomainFromUrl === "function") return getDomainFromUrl(url, { collapseSubdomains: false });
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function countLetters(text, counts) {
  const normalized = String(text || "").toLowerCase();
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    if (code < 97 || code > 122) continue;
    const letter = normalized[i];
    counts[letter] = (counts[letter] || 0) + 1;
  }
}

function countKeywordTabs(text, keywords) {
  const hay = String(text || "").toLowerCase();
  return keywords.some((keyword) => hay.includes(keyword)) ? 1 : 0;
}

function formatTemplate(template, values) {
  let text = String(template || "");
  values.forEach((value, index) => {
    text = text.split(`$${index + 1}`).join(String(value));
  });
  return text;
}

function formatAchievementReason(achievement, current, target) {
  const base = formatTemplate(achievement.description || "", [target]);
  if (!base) return "";
  if (typeof current === "number" && typeof target === "number") {
    return `${base} (Current: ${current})`;
  }
  return base;
}

function hasEmoji(text) {
  return /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(String(text || ""));
}

function computeAchievementStats(tabs, context = {}) {
  const now = typeof context.now === "number" ? context.now : Date.now();
  const letterCounts = {};
  const domainSet = new Set();
  const domainCounts = new Map();
  const keywordCounts = { starTrek: 0, starWars: 0, fantasy: 0, sports: 0, recipe: 0, office: 0, inbox: 0 };
  const groupSet = new Set();
  const pinnedByWindow = new Map();
  const pinnedByGroup = new Map();
  const splitViewMap = new Map();
  const tabWordRegex = /\btab\b/i;

  let vowelCount = 0;
  let totalLetters = 0;
  let consonantCount = 0;
  let pinnedTabs = 0;
  let groupedTabs = 0;
  let emojiTitles = 0;
  let longestTitleLength = 0;
  let shortestTitleLength = Infinity;
  let recentTabs = 0;
  let nightOwlTabs = 0;
  let sunriseTabs = 0;
  let weekendTabs = 0;
  let oldTabs7Days = 0;
  let oldestTabAgeDays = 0;
  let maxPinnedInWindow = 0;
  let maxPinnedInGroup = 0;
  let maxDomainCount = 0;
  let googleTabs = 0;
  let tabWordTabs = 0;
  let splitViewGrouped = false;

  const tabsList = Array.isArray(tabs) ? tabs : [];

  for (const tab of tabsList) {
    if (tab.pinned) {
      pinnedTabs += 1;
      const windowId = typeof tab.windowId === "number" ? tab.windowId : "unknown";
      pinnedByWindow.set(windowId, (pinnedByWindow.get(windowId) || 0) + 1);
      if (typeof tab.groupId === "number" && tab.groupId >= 0) {
        pinnedByGroup.set(tab.groupId, (pinnedByGroup.get(tab.groupId) || 0) + 1);
      }
    }

    if (typeof tab.groupId === "number" && tab.groupId >= 0) {
      groupedTabs += 1;
      groupSet.add(tab.groupId);
    }

    const title = tab.title || "";
    const trimmedTitle = String(title).trim();
    if (trimmedTitle.length) {
      longestTitleLength = Math.max(longestTitleLength, trimmedTitle.length);
      shortestTitleLength = Math.min(shortestTitleLength, trimmedTitle.length);
    }
    if (hasEmoji(title)) emojiTitles += 1;
    if (tabWordRegex.test(title)) tabWordTabs += 1;

    countLetters(title, letterCounts);

    const url = tab.url || tab.pendingUrl || "";
    if (isWebUrlLocal(url)) {
      const domain = getDomainLocal(url);
      if (domain) {
        domainSet.add(domain);
        const nextCount = (domainCounts.get(domain) || 0) + 1;
        domainCounts.set(domain, nextCount);
        maxDomainCount = Math.max(maxDomainCount, nextCount);
        if (domain === "google.com" || domain.startsWith("google.")) {
          googleTabs += 1;
        }
      }
    }

    const haystack = `${title} ${url}`;
    keywordCounts.starTrek += countKeywordTabs(haystack, KEYWORD_SETS.starTrek);
    keywordCounts.starWars += countKeywordTabs(haystack, KEYWORD_SETS.starWars);
    keywordCounts.fantasy += countKeywordTabs(haystack, KEYWORD_SETS.fantasy);
    keywordCounts.sports += countKeywordTabs(haystack, KEYWORD_SETS.sports);
    keywordCounts.recipe += countKeywordTabs(haystack, KEYWORD_SETS.recipe);
    keywordCounts.office += countKeywordTabs(haystack, KEYWORD_SETS.office);
    keywordCounts.inbox += countKeywordTabs(haystack, KEYWORD_SETS.inbox);

    if (tab.lastAccessed) {
      const ageMs = now - tab.lastAccessed;
      if (ageMs >= 7 * 24 * 3600000) oldTabs7Days += 1;
      oldestTabAgeDays = Math.max(oldestTabAgeDays, Math.floor(ageMs / 86400000));
      if (ageMs <= 7 * 60 * 1000) recentTabs += 1;

      const dt = new Date(tab.lastAccessed);
      const hour = dt.getHours();
      if (hour >= 0 && hour < 4) nightOwlTabs += 1;
      if (hour >= 5 && hour < 7) sunriseTabs += 1;
      const day = dt.getDay();
      if (day === 0 || day === 6) weekendTabs += 1;
    }

    const splitId = typeof tab.splitViewId === "number" ? tab.splitViewId : null;
    if (splitId !== null) {
      const noneValue = (typeof chrome !== "undefined" && chrome.tabs && typeof chrome.tabs.SPLIT_VIEW_ID_NONE === "number")
        ? chrome.tabs.SPLIT_VIEW_ID_NONE
        : -1;
      if (splitId !== noneValue) {
        const entry = splitViewMap.get(splitId) || { total: 0, grouped: 0 };
        entry.total += 1;
        if (typeof tab.groupId === "number" && tab.groupId >= 0) entry.grouped += 1;
        splitViewMap.set(splitId, entry);
      }
    }
  }

  for (const count of pinnedByWindow.values()) {
    maxPinnedInWindow = Math.max(maxPinnedInWindow, count);
  }
  for (const count of pinnedByGroup.values()) {
    maxPinnedInGroup = Math.max(maxPinnedInGroup, count);
  }
  for (const entry of splitViewMap.values()) {
    if (entry.total >= 2 && entry.grouped >= 2) {
      splitViewGrouped = true;
      break;
    }
  }

  vowelCount =
    (letterCounts.a || 0) +
    (letterCounts.e || 0) +
    (letterCounts.i || 0) +
    (letterCounts.o || 0) +
    (letterCounts.u || 0);
  totalLetters = Object.values(letterCounts).reduce((sum, value) => sum + value, 0);
  consonantCount = Math.max(0, totalLetters - vowelCount);

  const readingQueue = Array.isArray(context.readingQueue) ? context.readingQueue : [];
  const snoozes = Array.isArray(context.snoozes) ? context.snoozes : [];
  const analytics = (context.analytics && typeof context.analytics === "object") ? context.analytics : {};
  const sessions = Array.isArray(context.sessions) ? context.sessions : [];
  const closedHistory = Array.isArray(context.closedHistory) ? context.closedHistory : [];

  const snoozedCount = Number(analytics.snoozed || 0);
  const snoozeRestoredCount = Number(analytics.snoozeRestored || 0);
  const duplicatesClosedTotal = Number(analytics.duplicatesClosedManual || 0) + Number(analytics.duplicatesAutoClosed || 0);
  const tabsClosedManual = Number(analytics.tabsClosedManual || 0);
  const sessionsSaved = Number(analytics.sessionsSaved || 0);
  const sessionsRestored = Number(analytics.sessionsRestored || 0);

  const thirtyDaysAgo = now - 30 * 24 * 3600000;
  const hasOldSession = sessions.some((session) => session && session.createdAt && session.createdAt <= thirtyDaysAgo);
  const closedLastMinute = closedHistory.filter((entry) => entry && entry.closedAt && entry.closedAt >= now - 60000).length;

  return {
    totalTabs: tabsList.length,
    pinnedTabs,
    groupedTabs,
    groupCount: groupSet.size,
    uniqueDomains: domainSet.size,
    maxDomainCount,
    googleTabs,
    tabWordTabs,
    letterCounts,
    vowelCount,
    consonantCount,
    emojiTitles,
    longestTitleLength,
    shortestTitleLength: shortestTitleLength === Infinity ? 0 : shortestTitleLength,
    recentTabs,
    nightOwlTabs,
    sunriseTabs,
    weekendTabs,
    oldTabs7Days,
    oldestTabAgeDays,
    maxPinnedInWindow,
    maxPinnedInGroup,
    splitViewGrouped,
    readingQueueCount: readingQueue.length,
    snoozedCount,
    snoozeRestoredCount,
    duplicatesClosedTotal,
    tabsClosedManual,
    sessionsSaved,
    sessionsRestored,
    hasOldSession,
    closedLastMinute,
    keywordCounts
  };
}

function updateAchievementState(stats, state) {
  const base = state && typeof state === "object" ? state : {};
  const unlocked = { ...(base.unlocked || {}) };
  let meta = { ...(base.meta || {}) };
  const now = Date.now();

  for (const achievement of ACHIEVEMENTS) {
    let current = achievement.getCurrent ? achievement.getCurrent(stats) : 0;
    let target = achievement.target || 1;
    let unlockedNow = current >= target;

    if (typeof achievement.evaluate === "function") {
      const result = achievement.evaluate(stats, { unlocked, meta, now });
      if (result) {
        if (typeof result.current === "number") current = result.current;
        if (typeof result.target === "number") target = result.target;
        if (typeof result.unlocked === "boolean") unlockedNow = result.unlocked;
        if (result.meta && typeof result.meta === "object") meta = result.meta;
      }
    }

    if (unlockedNow && !unlocked[achievement.id]) {
      const reason = formatAchievementReason(achievement, current, target);
      unlocked[achievement.id] = { unlockedAt: now, value: current, reason };
    }
  }

  return {
    unlocked,
    updatedAt: now,
    meta
  };
}

if (typeof window !== "undefined") {
  window.ACHIEVEMENTS = ACHIEVEMENTS;
  window.ACHIEVEMENT_TARGETS = ACHIEVEMENT_TARGETS;
  window.computeAchievementStats = computeAchievementStats;
  window.updateAchievementState = updateAchievementState;
}

if (typeof self !== "undefined") {
  self.ACHIEVEMENTS = ACHIEVEMENTS;
  self.ACHIEVEMENT_TARGETS = ACHIEVEMENT_TARGETS;
  self.computeAchievementStats = computeAchievementStats;
  self.updateAchievementState = updateAchievementState;
}
