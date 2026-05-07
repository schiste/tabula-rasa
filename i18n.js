/* Lightweight i18n runtime for Tabula Rasa */

let _i18nLocale = "en";
let _i18nMessages = {};
let _i18nReady = false;
const RTL_LANGUAGES = new Set(["ar", "he", "fa", "ur", "ps", "dv", "ku"]);

function normalizeLocaleCode(locale) {
  if (typeof normalizeLocale === "function") return normalizeLocale(locale);
  if (!locale || typeof locale !== "string") return "";
  const cleaned = locale.replace(/_/g, "-");
  const parts = cleaned.split("-").filter(Boolean);
  if (!parts.length) return "";
  const language = parts[0].toLowerCase();
  if (parts.length === 1) return language;
  const region = parts[1].toUpperCase();
  return `${language}-${region}`;
}

async function loadLocale(locale) {
  const normalized = normalizeLocaleCode(locale) || "en";
  const base = normalized.split("-")[0];
  const candidates = [];
  if (normalized) candidates.push(normalized);
  if (base && base !== normalized) candidates.push(base);
  if (!candidates.includes("en")) candidates.push("en");
  if (!candidates.includes("en-US")) candidates.push("en-US");

  for (const code of candidates) {
    try {
      const url = chrome.runtime.getURL("i18n/" + code + ".json");
      const res = await fetch(url);
      if (!res.ok) continue;
      _i18nMessages = await res.json();
      _i18nLocale = code;
      _i18nReady = true;
      return;
    } catch {
      // Try next candidate.
    }
  }

  _i18nMessages = {};
  _i18nLocale = normalized || "en";
  _i18nReady = true;
}

function t(key) {
  if (!_i18nReady) return key;
  var msg = _i18nMessages[key];
  if (msg === undefined) return key;
  if (arguments.length <= 1) return msg;
  for (var i = 1; i < arguments.length; i++) {
    msg = msg.split("$" + i).join(String(arguments[i]));
  }
  return msg;
}

function getLocaleDirection(locale) {
  const normalized = normalizeLocaleCode(locale);
  const base = normalized.split("-")[0];
  return RTL_LANGUAGES.has(base) ? "rtl" : "ltr";
}

function applyLocaleToDocument(locale) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (!root) return;
  const normalized = normalizeLocaleCode(locale) || locale || "en";
  if (normalized) {
    root.setAttribute("lang", normalized);
  }
  root.setAttribute("dir", getLocaleDirection(normalized));
}

function applyI18n(root) {
  if (!root) {
    if (typeof document === "undefined") return;
    root = document;
  }
  if (!root.querySelectorAll) return;
  var els = root.querySelectorAll("[data-i18n]");
  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    var key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  }
  var tooltips = root.querySelectorAll("[data-i18n-tooltip]");
  for (var j = 0; j < tooltips.length; j++) {
    var tip = tooltips[j];
    var tKey = tip.getAttribute("data-i18n-tooltip");
    if (tKey) {
      var tooltipText = t(tKey);
      tip.setAttribute("data-tooltip", tooltipText);
      tip.setAttribute("title", tooltipText);
    }
  }
  var placeholders = root.querySelectorAll("[data-i18n-placeholder]");
  for (var k = 0; k < placeholders.length; k++) {
    var ph = placeholders[k];
    var pKey = ph.getAttribute("data-i18n-placeholder");
    if (pKey) ph.placeholder = t(pKey);
  }
  var titles = root.querySelectorAll("[data-i18n-title]");
  for (var l = 0; l < titles.length; l++) {
    var ti = titles[l];
    var tiKey = ti.getAttribute("data-i18n-title");
    if (tiKey) ti.title = t(tiKey);
  }
  var ariaLabels = root.querySelectorAll("[data-i18n-aria-label]");
  for (var m = 0; m < ariaLabels.length; m++) {
    var al = ariaLabels[m];
    var alKey = al.getAttribute("data-i18n-aria-label");
    if (alKey) al.setAttribute("aria-label", t(alKey));
  }
}

async function initI18n(options) {
  options = options || {};
  var settings = await loadSettings();
  var locale = settings.language || "en";
  await loadLocale(locale);
  applyLocaleToDocument(locale);
  if (options.apply !== false) applyI18n();
}

if (typeof window !== "undefined") {
  window.applyLocaleToDocument = applyLocaleToDocument;
}

if (typeof self !== "undefined") {
  self.applyLocaleToDocument = applyLocaleToDocument;
}
