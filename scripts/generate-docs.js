const fs = require("fs");
const path = require("path");

const { FEATURE_REGISTRY, SETTINGS_DOCS } = require("../feature-registry.js");

const docsDir = path.join(__dirname, "..", "docs");
fs.mkdirSync(docsDir, { recursive: true });

function groupByCategory(list, key = "category") {
  const map = new Map();
  for (const item of list) {
    const category = item[key] || "Other";
    if (!map.has(category)) map.set(category, []);
    map.get(category).push(item);
  }
  return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}

function renderFeatures() {
  let out = "# Features\n\n";
  out += "Generated from `feature-registry.js`.\n\n";
  for (const [category, items] of groupByCategory(FEATURE_REGISTRY)) {
    out += `## ${category}\n\n`;
    for (const feature of items) {
      out += `- **${feature.name}** (${feature.id}) — ${feature.description}\n`;
      if (feature.status) out += `  - Status: ${feature.status}\n`;
      if (feature.settings && feature.settings.length) {
        out += `  - Settings: ${feature.settings.join(", ")}\n`;
      }
      if (feature.ui && feature.ui.length) {
        out += `  - UI: ${feature.ui.join(", ")}\n`;
      }
      if (feature.tags && feature.tags.length) {
        out += `  - Tags: ${feature.tags.join(", ")}\n`;
      }
    }
    out += "\n";
  }
  return out;
}

function renderSettings() {
  let out = "# Settings Reference\n\n";
  out += "Generated from `feature-registry.js`.\n\n";
  for (const [category, items] of groupByCategory(SETTINGS_DOCS)) {
    out += `## ${category}\n\n`;
    for (const setting of items) {
      out += `- **${setting.label}** (\`${setting.key}\`)\n`;
      out += `  - Type: ${setting.type}\n`;
      out += `  - Default: ${JSON.stringify(setting.defaultValue)}\n`;
      out += `  - ${setting.description}\n`;
    }
    out += "\n";
  }
  return out;
}

fs.writeFileSync(path.join(docsDir, "FEATURES.md"), renderFeatures(), "utf8");
fs.writeFileSync(path.join(docsDir, "SETTINGS.md"), renderSettings(), "utf8");

console.log("Docs generated in /docs");
