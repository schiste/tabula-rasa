const searchInput = document.getElementById("feature-search");
const featureList = document.getElementById("feature-list");
const settingsDocs = document.getElementById("settings-docs");
const toggleableFilter = document.getElementById("toggleable-filter");

let currentSettings = {};

const HOST_PERMISSION_FEATURES = new Set(["featurePredictivePreload", "featureTabSummaries"]);

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function tOr(key, fallback) {
  const value = t(key);
  return value === key ? fallback : value;
}

function getCategoryLabel(category) {
  const key = `category_${slugify(category || "other")}`;
  return tOr(key, category || t("category_other"));
}

function getStatusLabel(status) {
  const key = `status_${slugify(status || "stable")}`;
  return tOr(key, status || t("status_stable"));
}

function getTierLabel(tier) {
  const key = `tier_${slugify(tier)}`;
  return tOr(key, tier);
}

function getUiLabel(uiItem) {
  if (!uiItem) return "";
  const base = uiItem.replace(/\.html$/i, "");
  const key = `ui_${slugify(base)}`;
  return tOr(key, uiItem);
}

function getTagLabel(tag) {
  const key = `tag_${slugify(tag)}`;
  return tOr(key, tag);
}

function getFeatureName(feature) {
  return tOr(`feature_${feature.id}_name`, feature.name || feature.id);
}

function getFeatureDescription(feature) {
  return tOr(`feature_${feature.id}_description`, feature.description || "");
}

function getSettingLabel(setting) {
  return tOr(`setting_${setting.key}_label`, setting.label || setting.key);
}

function getSettingDescription(setting) {
  return tOr(`setting_${setting.key}_description`, setting.description || "");
}

function getSettingTypeLabel(setting) {
  const key = `setting_type_${slugify(setting.type)}`;
  return tOr(key, setting.type || "");
}

const DEFAULT_VALUE_LABELS = {
  scope: {
    all: "opt_all_windows",
    current: "opt_current_window"
  },
  viewMode: {
    "group-domain": "opt_groups_domains",
    group: "opt_groups_only",
    domain: "opt_domains_only",
    flat: "opt_flat"
  },
  sortMode: {
    lastAccessAsc: "opt_last_access_oldest",
    lastAccessDesc: "opt_last_access_newest",
    az: "opt_az",
    za: "opt_za"
  },
  filterPinned: {
    all: "opt_all",
    pinned: "opt_only_pinned",
    unpinned: "opt_only_unpinned"
  },
  focusExistingMatchMode: {
    exact: "opt_exact",
    ignoreHash: "opt_ignore_hash",
    ignoreQuery: "opt_ignore_query",
    ignoreTracking: "opt_ignore_tracking"
  },
  duplicatesMatchMode: {
    exact: "opt_exact",
    ignoreHash: "opt_ignore_hash",
    ignoreQuery: "opt_ignore_query",
    ignoreTracking: "opt_ignore_tracking"
  },
  oldTabsGroupColor: {
    grey: "opt_grey",
    blue: "opt_blue",
    red: "opt_red",
    yellow: "opt_yellow",
    green: "opt_green",
    pink: "opt_pink",
    purple: "opt_purple",
    cyan: "opt_cyan",
    orange: "opt_orange"
  }
};

function formatDefaultValue(value) {
  if (Array.isArray(value) || (value && typeof value === "object")) return JSON.stringify(value);
  return String(value);
}

function getSettingDefaultValue(setting) {
  const raw = setting.defaultValue;
  if (typeof raw === "boolean") {
    return t(raw ? "value_true" : "value_false");
  }
  if (typeof raw === "string") {
    if (setting.key === "oldTabsGroupTitle") return t("default_old_tabs_group");
    const map = DEFAULT_VALUE_LABELS[setting.key];
    if (map && map[raw]) return t(map[raw]);
    const localized = t(`setting_${setting.key}_default`);
    if (localized !== `setting_${setting.key}_default`) return localized;
  }
  return formatDefaultValue(raw);
}

function getFeaturesList() {
  if (Array.isArray(window.FEATURE_REGISTRY)) return window.FEATURE_REGISTRY;
  if (typeof self !== "undefined" && Array.isArray(self.FEATURE_REGISTRY)) return self.FEATURE_REGISTRY;
  return [];
}

function getSettingsList() {
  if (Array.isArray(window.SETTINGS_DOCS)) return window.SETTINGS_DOCS;
  if (typeof self !== "undefined" && Array.isArray(self.SETTINGS_DOCS)) return self.SETTINGS_DOCS;
  return [];
}

function clearElementLocal(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function normalize(value) {
  return String(value || "").toLowerCase();
}

function matchesFeature(feature, term) {
  if (!term) return true;
  const uiLabels = (feature.ui || []).map(getUiLabel);
  const tagLabels = (feature.tags || []).map(getTagLabel);
  const text = [
    feature.id,
    getFeatureName(feature),
    getFeatureDescription(feature),
    getCategoryLabel(feature.category),
    getStatusLabel(feature.status),
    ...tagLabels,
    ...(feature.tags || []),
    ...(feature.settings || []),
    ...uiLabels,
    ...(feature.ui || [])
  ].map(normalize).join(" ");
  return text.includes(term);
}

function matchesSetting(setting, term) {
  if (!term) return true;
  const text = [
    setting.key,
    getSettingLabel(setting),
    getSettingDescription(setting),
    getCategoryLabel(setting.category),
    getSettingTypeLabel(setting),
    setting.type,
    String(setting.defaultValue)
  ].map(normalize).join(" ");
  return text.includes(term);
}

function renderFeatures(term) {
  clearElementLocal(featureList);
  const FEATURES_LIST = getFeaturesList();
  if (!FEATURES_LIST.length) {
    const empty = document.createElement("div");
    empty.className = "panel-item";
    empty.textContent = t("empty_no_features");
    featureList.appendChild(empty);
    return;
  }

  const onlyToggleable = toggleableFilter && toggleableFilter.checked;
  const filtered = FEATURES_LIST.filter((f) => matchesFeature(f, term) && (!onlyToggleable || f.toggleable));
  const byCategory = new Map();
  for (const feature of filtered) {
    const category = getCategoryLabel(feature.category);
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category).push(feature);
  }

  for (const [category, items] of Array.from(byCategory.entries()).sort()) {
    const section = document.createElement("div");
    section.className = "feature-section";

    const header = document.createElement("div");
    header.className = "feature-section-title";
    header.textContent = category;
    section.appendChild(header);

    for (const feature of items) {
      const featureName = getFeatureName(feature);
      const featureDescription = getFeatureDescription(feature);
      const statusLabel = getStatusLabel(feature.status || "stable");
      const tierLabel = feature.tier ? getTierLabel(feature.tier) : "";

      const card = document.createElement("div");
      card.className = "feature-card";

      const titleRow = document.createElement("div");
      titleRow.className = "feature-title-row";

      const title = document.createElement("div");
      title.className = "feature-title";
      title.textContent = featureName;
      titleRow.appendChild(title);

      // Tier badge
      if (feature.tier) {
        const badge = document.createElement("span");
        badge.className = `feature-tier tier-${feature.tier}`;
        badge.textContent = tierLabel;
        badge.setAttribute("data-tooltip", t("tooltip_tier", tierLabel));
        titleRow.appendChild(badge);
      }

      // Toggle switch for toggleable features
      if (feature.toggleable && feature.settingsKey) {
        const toggle = document.createElement("label");
        toggle.className = "feature-toggle";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = !!currentSettings[feature.settingsKey];
        input.setAttribute("aria-label", t("aria_toggle_feature", featureName));
        input.addEventListener("change", () => {
          const save = () => {
            const patch = { [feature.settingsKey]: input.checked };
            currentSettings[feature.settingsKey] = input.checked;
            saveSettings(patch);
          };
          if (input.checked && HOST_PERMISSION_FEATURES.has(feature.settingsKey)) {
            // Must stay synchronous so the request runs inside the user gesture.
            chrome.permissions.request({ origins: ["<all_urls>"] }, (granted) => {
              if (chrome.runtime.lastError || !granted) {
                input.checked = false;
                input.title = t("permission_denied");
                return;
              }
              save();
            });
            return;
          }
          save();
        });
        const slider = document.createElement("span");
        slider.className = "toggle-slider";
        toggle.appendChild(input);
        toggle.appendChild(slider);
        titleRow.appendChild(toggle);
      }

      card.appendChild(titleRow);

      const description = document.createElement("div");
      description.className = "feature-description";
      description.textContent = featureDescription;
      card.appendChild(description);

      const meta = document.createElement("div");
      meta.className = "feature-meta";
      const status = document.createElement("span");
      status.textContent = statusLabel;
      meta.appendChild(status);

      if (feature.ui && feature.ui.length) {
        const ui = document.createElement("span");
        const uiLabels = feature.ui.map(getUiLabel).join(", ");
        ui.textContent = t("feature_ui_prefix", uiLabels);
        meta.appendChild(ui);
      }
      card.appendChild(meta);

      if (feature.tags && feature.tags.length) {
        const tags = document.createElement("div");
        tags.className = "feature-tags";
        for (const tag of feature.tags) {
          const chip = document.createElement("span");
          chip.className = "feature-tag";
          chip.textContent = getTagLabel(tag);
          tags.appendChild(chip);
        }
        card.appendChild(tags);
      }

      section.appendChild(card);
    }

    featureList.appendChild(section);
  }
}

function renderSettings(term) {
  clearElementLocal(settingsDocs);
  const SETTINGS_LIST = getSettingsList();
  if (!SETTINGS_LIST.length) {
    const empty = document.createElement("div");
    empty.className = "panel-item";
    empty.textContent = t("empty_no_settings_docs");
    settingsDocs.appendChild(empty);
    return;
  }

  const filtered = SETTINGS_LIST.filter((s) => matchesSetting(s, term));
  const byCategory = new Map();
  for (const setting of filtered) {
    const category = getCategoryLabel(setting.category);
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category).push(setting);
  }

  for (const [category, items] of Array.from(byCategory.entries()).sort()) {
    const section = document.createElement("div");
    section.className = "settings-section";

    const header = document.createElement("div");
    header.className = "feature-section-title";
    header.textContent = category;
    section.appendChild(header);

    for (const setting of items) {
      const settingLabel = getSettingLabel(setting);
      const settingDescription = getSettingDescription(setting);
      const settingType = getSettingTypeLabel(setting);

      const card = document.createElement("div");
      card.className = "settings-card";
      const title = document.createElement("div");
      title.className = "feature-title";
      title.textContent = settingLabel;
      const description = document.createElement("div");
      description.className = "feature-description";
      description.textContent = settingDescription;
      const meta = document.createElement("div");
      meta.className = "feature-meta";
      meta.textContent = t("features_type_prefix", settingType, getSettingDefaultValue(setting));
      card.appendChild(title);
      card.appendChild(description);
      card.appendChild(meta);
      section.appendChild(card);
    }

    settingsDocs.appendChild(section);
  }
}

function renderAll() {
  const term = normalize(searchInput.value);
  renderFeatures(term);
  renderSettings(term);
}

searchInput.addEventListener("input", renderAll);
if (toggleableFilter) toggleableFilter.addEventListener("change", renderAll);

async function init() {
  currentSettings = await loadSettings();
  await initI18n();
  renderAll();
}

init();
