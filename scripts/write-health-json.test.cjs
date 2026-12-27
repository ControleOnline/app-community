const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildHealth, readMinVersion, writeHealth } = require("./write-health-json.cjs");

test("health.json follows the healthcheck contract", () => {
  const data = buildHealth({ GITHUB_SHA: "abc123", HEALTH_DOMAIN: "https://x.test" }, { version: "1.2.3" }, new Date("2026-12-18T10:00:00Z"));
  assert.equal(data.status, "ok");
  assert.equal(data.version, "1.2.3");
  assert.equal(data.commit, "abc123");
  assert.equal(new Date(data.timestamp).toISOString(), "2026-12-18T10:00:00.000Z");
});

test("writeHealth creates dist/health.json", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "health-"));
  const file = writeHealth(dir, buildHealth({}, { version: "9" }));
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).version, "9");
});

test("health.json carries min_version for the in-app update block (#2258)", () => {
  assert.equal(buildHealth({}, { version: "1.10.320" }, new Date(), "1.10.300").min_version, "1.10.300");
  assert.match(readMinVersion(), /^\d+(\.\d+)*$/);
  assert.equal(readMinVersion({ minVersion: "latest" }), null);
  assert.equal(readMinVersion({}), null);
});

test("the policy never blocks the version being published", () => {
  const pkg = require("../package.json");
  const cmp = (a, b) => {
    const x = a.split(".").map(Number);
    const y = b.split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
      if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    }
    return 0;
  };
  assert.ok(cmp(readMinVersion(), pkg.version) <= 0);
});
