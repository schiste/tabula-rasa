"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

/** Run a classic script in a fresh context and return the named top-level bindings. */
function loadClassicScript(file, names, sandbox = {}) {
  const code = fs.readFileSync(path.join(ROOT, file), "utf8");
  const ctx = vm.createContext({ console, ...sandbox });
  return vm.runInContext(`${code}\n;({ ${names.join(", ")} })`, ctx, { filename: file });
}

module.exports = { ROOT, loadClassicScript };
