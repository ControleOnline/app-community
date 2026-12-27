#!/usr/bin/env node
// Writes dist/health.json after the web export (#1858): static healthcheck for frontends without PHP.
// Same contract as healthcheck-sdk (status, version, timestamp); extra fields are ignored by the monitor.
// min_version (app-community#2258): every app below it shows the "Atualize o app para continuar" block
// (src/appUpdate). Raise it in config/app-version-policy.json only when older apps really break.
const fs = require("node:fs");
const path = require("node:path");

function readMinVersion(policy = require("../config/app-version-policy.json")) {
  const value = String(policy?.minVersion || "").trim();
  return /^\d+(\.\d+)*$/.test(value) ? value : null;
}

function buildHealth(env = process.env, pkg = require("../package.json"), now = new Date(), minVersion = readMinVersion()) {
  return {
    status: "ok",
    version: String(pkg.version),
    min_version: minVersion,
    timestamp: now.toISOString(),
    service: "app-community-web",
    commit: env.GITHUB_SHA || "unknown",
    domain: env.HEALTH_DOMAIN || null,
    built_at: now.toISOString(),
  };
}

function writeHealth(dir, data) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "health.json");
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  return file;
}

if (require.main === module) {
  const dir = process.argv[2] || path.join(__dirname, "..", "dist");
  console.log("health.json written:", writeHealth(dir, buildHealth()));
}

module.exports = { buildHealth, readMinVersion, writeHealth };
