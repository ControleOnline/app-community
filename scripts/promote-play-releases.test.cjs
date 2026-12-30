const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const yaml = require("yaml");
const {
  APPS, parseServiceAccount, resolveApps, newestRelease, productionRelease, signJwt, run,
} = require("./promote-play-releases.cjs");

const root = path.resolve(__dirname, "..");
const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const sa = { client_email: "ci@test.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) };
const saB64 = Buffer.from(JSON.stringify(sa)).toString("base64");

// Fake Play API: tracks per package, records every call.
function fakePlay(tracks, { commitError } = {}) {
  const calls = [];
  let edit = 0;
  const reply = (status, data) => ({ ok: status < 400, status, json: async () => data, text: async () => JSON.stringify(data) });
  const fetchImpl = async (url, init) => {
    calls.push(`${init.method} ${url.replace(/^.*\/applications\//, "")}`);
    if (url.includes("oauth2")) return reply(200, { access_token: "t" });
    const [pkg, , editId, , track] = url.replace(/^.*\/applications\//, "").split(/[/?]/);
    if (init.method === "POST" && url.endsWith("/edits")) return reply(200, { id: `e${++edit}` });
    if (url.includes(":commit")) {
      if (commitError && !url.includes("changesNotSentForReview=true")) return reply(400, { error: { message: commitError } });
      return reply(200, { id: editId });
    }
    if (init.method === "GET") return tracks[pkg]?.[track] ? reply(200, tracks[pkg][track]) : reply(404, { error: { message: "not found" } });
    if (init.method === "PUT") return reply(200, JSON.parse(init.body));
    return reply(204, {});
  };
  return { calls, fetchImpl };
}

test("package list = Play apps of the deploy android job, without Jagunços nor publish_play=false", () => {
  const workflow = yaml.parse(fs.readFileSync(path.join(root, ".github/workflows/deploy.yml"), "utf8"));
  const fromDeploy = workflow.jobs.android.strategy.matrix.include
    .filter((e) => !e.client && e.publish_play !== "false")
    .map((e) => `com.controleonline.${new URL(e.app_domain).host.split(".")[0]}`)
    .sort();
  const main = APPS.filter((a) => a.account === "main").map((a) => a.packageName).sort();
  assert.deepEqual(main, fromDeploy);
  assert.ok(!APPS.some((a) => /jaguncos|\.mkt$|\.menu$/.test(a.packageName)));
  assert.equal(APPS.find((a) => a.packageName === "com.lavego.shop").account, "lavego_shop");
});

test("service account accepts base64 (deploy.yml format) and raw JSON, without echoing it", () => {
  assert.equal(parseServiceAccount(saB64).client_email, sa.client_email);
  assert.equal(parseServiceAccount(JSON.stringify(sa)).client_email, sa.client_email);
  assert.equal(parseServiceAccount(""), null);
  assert.throws(() => parseServiceAccount("bm90LWpzb24="), (e) => !e.message.includes("not-json"));
});

test("packages input filters the list and refuses packages outside it", () => {
  assert.equal(resolveApps("").length, APPS.length);
  assert.deepEqual(resolveApps(" com.controleonline.crm ,com.controleonline.pos").map((a) => a.packageName), ["com.controleonline.crm", "com.controleonline.pos"]);
  assert.throws(() => resolveApps("br.com.jaguncos.ppc"), /outside the promotion list/);
});

test("newest internal release goes to production as completed with the same versionCodes", () => {
  const internal = newestRelease({ releases: [
    { name: "1.10.340", versionCodes: ["253700011"], status: "completed" },
    { name: "1.10.344", versionCodes: ["253800021"], status: "draft", releaseNotes: [{ language: "pt-BR", text: "x" }] },
  ] });
  assert.equal(internal.name, "1.10.344");
  assert.deepEqual(productionRelease(internal), { name: "1.10.344", versionCodes: ["253800021"], status: "completed", releaseNotes: [{ language: "pt-BR", text: "x" }] });
  assert.equal(newestRelease({}), null);
});

test("JWT is RS256-signed by the service account key", () => {
  const [h, p, s] = signJwt(sa, 1000).split(".");
  assert.equal(JSON.parse(Buffer.from(p, "base64url")).scope, "https://www.googleapis.com/auth/androidpublisher");
  assert.ok(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, "base64url")));
});

const internalOnly = { internal: { releases: [{ name: "1.10.344", versionCodes: ["253800021"], status: "completed" }] } };

test("dry run reads both tracks, never updates or commits, and deletes the edit", async () => {
  const play = fakePlay({ "com.controleonline.crm": internalOnly });
  const [row] = await run({ PLAY_SERVICE_ACCOUNT: saB64, PACKAGES: "com.controleonline.crm" }, { fetchImpl: play.fetchImpl, log: () => {} });
  assert.equal(row.result, "dry-run");
  assert.ok(!play.calls.some((c) => c.startsWith("PUT") || c.includes(":commit")));
  assert.ok(play.calls.includes("DELETE com.controleonline.crm/edits/e1"));
});

test("live run updates production and commits; retries the commit with changesNotSentForReview", async () => {
  const play = fakePlay({ "com.controleonline.service": internalOnly }, { commitError: "Changes cannot be sent for review automatically" });
  const [row] = await run({ PLAY_SERVICE_ACCOUNT: saB64, PACKAGES: "com.controleonline.service", DRY_RUN: "false" }, { fetchImpl: play.fetchImpl, log: () => {} });
  assert.equal(row.result, "promoted");
  assert.deepEqual(row.productionAfter.versionCodes, ["253800021"]);
  assert.ok(play.calls.includes("POST com.controleonline.service/edits/e2:commit?changesNotSentForReview=true"));
});

test("a refused app is recorded and the others continue; already-promoted apps are skipped", async () => {
  const play = fakePlay({
    "com.controleonline.crm": { ...internalOnly, production: { releases: [{ versionCodes: ["253800021"], status: "completed" }] } },
  });
  const rows = await run({ PLAY_SERVICE_ACCOUNT: saB64, PACKAGES: "com.controleonline.pos,com.controleonline.crm,com.lavego.shop", DRY_RUN: "false" }, { fetchImpl: play.fetchImpl, log: () => {} });
  assert.deepEqual(rows.map((r) => r.packageName), ["com.controleonline.crm", "com.controleonline.pos", "com.lavego.shop"]);
  assert.deepEqual(rows.map((r) => r.result), ["skipped", "skipped", "error"]);
  assert.match(rows[0].detail, /already has this version/);
  assert.match(rows[1].detail, /no release on the internal track/);
  assert.match(rows[2].detail, /no service account configured/);
});
