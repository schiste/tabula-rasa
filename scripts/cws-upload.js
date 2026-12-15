#!/usr/bin/env node
// Uploads a ZIP to the Chrome Web Store as a DRAFT (API v2). Never publishes:
// submitting for review is done manually in the Developer Dashboard.
// Usage: node scripts/cws-upload.js [--dry-run] [--verbose] <zip>
// Env:   CWS_ACCESS_TOKEN, CWS_PUBLISHER_ID, CWS_EXTENSION_ID
const fs = require("fs");

const API = "https://chromewebstore.googleapis.com";
const POLL_INTERVAL_MS = 5000;
const POLL_TIMEOUT_MS = 5 * 60 * 1000;

function redact(text, token) {
  let out = String(text);
  if (token) out = out.split(token).join("[REDACTED]");
  return out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/g, "Bearer [REDACTED]");
}

// Returns a list of missing env var names.
function missingEnv(env) {
  return ["CWS_ACCESS_TOKEN", "CWS_PUBLISHER_ID", "CWS_EXTENSION_ID"].filter((k) => !env[k]);
}

// Finds the upload state, which may be nested in the response.
function extractState(json) {
  if (!json || typeof json !== "object") return undefined;
  if (typeof json.uploadState === "string") return json.uploadState;
  for (const value of Object.values(json)) {
    const nested = extractState(value);
    if (nested) return nested;
  }
  return undefined;
}

// Maps a state string to "success" | "progress" | "failure" | "unknown".
function classifyState(state) {
  const s = String(state || "").toUpperCase();
  if (s.includes("IN_PROGRESS")) return "progress";
  if (s.includes("FAIL")) return "failure";
  if (s === "SUCCEEDED" || s.includes("SUCCEED") || s.includes("SUCCESS")) return "success";
  return "unknown";
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const verbose = args.includes("--verbose");
  const zipPath = args.find((a) => !a.startsWith("--"));
  const env = process.env;
  const token = env.CWS_ACCESS_TOKEN;
  const log = (msg) => console.log(redact(msg, token));
  const die = (msg) => {
    console.error(redact(`FAIL: ${msg}`, token));
    process.exit(1);
  };

  const missing = missingEnv(env);
  if (missing.length) die(`missing environment variable(s): ${missing.join(", ")}`);
  if (!zipPath) die("usage: cws-upload.js [--dry-run] [--verbose] <zip>");
  if (!fs.existsSync(zipPath)) die(`zip not found: ${zipPath}`);
  const buf = fs.readFileSync(zipPath);
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) die(`${zipPath} is not a valid ZIP file`);

  const itemPath = `publishers/${env.CWS_PUBLISHER_ID}/items/${env.CWS_EXTENSION_ID}`;
  if (dryRun) {
    log(`Dry run OK: ${zipPath} (${(buf.length / 1024).toFixed(1)} KB) would be uploaded to ${itemPath}. No network calls made.`);
    return;
  }

  const headers = { Authorization: `Bearer ${token}` };
  log(`Uploading ${zipPath} to ${itemPath} ...`);
  const upRes = await fetch(`${API}/upload/v2/${itemPath}:upload`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/zip" },
    body: buf
  });
  const upText = await upRes.text();
  if (!upRes.ok) die(`upload failed (HTTP ${upRes.status}): ${upText}`);
  let upJson;
  try {
    upJson = JSON.parse(upText);
  } catch {
    die(`upload returned non-JSON response: ${upText}`);
  }
  if (verbose) log(`upload response: ${JSON.stringify(upJson)}`);

  let state = extractState(upJson);
  let kind = classifyState(state);
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  let loggedStatus = false;
  while (kind === "progress" || (kind === "unknown" && state === undefined)) {
    if (Date.now() > deadline) die("timed out waiting for upload to finish (5 min)");
    await sleep(POLL_INTERVAL_MS);
    const stRes = await fetch(`${API}/v2/${itemPath}:fetchStatus`, { headers });
    const stText = await stRes.text();
    if (!stRes.ok) die(`fetchStatus failed (HTTP ${stRes.status}): ${stText}`);
    let stJson;
    try {
      stJson = JSON.parse(stText);
    } catch {
      die(`fetchStatus returned non-JSON response: ${stText}`);
    }
    if (verbose && !loggedStatus) {
      log(`fetchStatus response: ${JSON.stringify(stJson)}`);
      loggedStatus = true;
    }
    state = extractState(stJson);
    kind = classifyState(state);
    log(`Upload state: ${state === undefined ? "(not reported)" : state}`);
    if (kind === "failure" || (kind === "unknown" && state !== undefined)) {
      die(`upload state "${state}": ${JSON.stringify(stJson)}`);
    }
  }
  if (kind === "failure" || kind === "unknown") die(`upload state "${state}": ${JSON.stringify(upJson)}`);

  log(`Upload succeeded (state: ${state}, version: ${upJson.crxVersion || "unknown"}).`);
  log("Draft uploaded. Open the Chrome Web Store Developer Dashboard to submit the draft for review.");
}

if (require.main === module) {
  main().catch((err) => {
    console.error(redact(`FAIL: ${err && err.message ? err.message : err}`, process.env.CWS_ACCESS_TOKEN));
    process.exit(1);
  });
}

module.exports = { redact, missingEnv, extractState, classifyState };
