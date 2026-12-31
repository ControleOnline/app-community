const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { uploadRelease } = require("./play-upload-fallback.cjs");
const { playClient } = require("./promote-play-releases.cjs");

const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const sa = { client_email: "ci@test.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) };
const options = { packageName: "br.com.x.app", track: "production", status: "completed", bundle: Buffer.from("aab") };

function fakePlay(commitError) {
  const calls = [];
  const statuses = [];
  let edit = 0;
  const reply = (status, data) => ({ ok: status < 400, status, json: async () => data, text: async () => JSON.stringify(data) });
  const fetchImpl = async (url, init) => {
    if (url.includes("oauth2")) return reply(200, { access_token: "t" });
    calls.push(`${init.method} ${url.replace(/^.*\/applications\//, "")}`);
    if (url.endsWith("/edits")) return reply(200, { id: `e${++edit}` });
    if (url.includes("/bundles")) return reply(200, { versionCode: 7 });
    if (init.method === "PUT") statuses.push(JSON.parse(init.body).releases[0].status);
    if (url.includes(":commit") && commitError && statuses.at(-1) !== "draft") {
      return reply(400, { error: { message: commitError } });
    }
    return reply(200, {});
  };
  return { calls, statuses, client: playClient(sa, fetchImpl) };
}

test("commit goes without changesNotSentForReview and keeps the requested status", async () => {
  const play = fakePlay();
  assert.deepEqual(await uploadRelease(play.client, options), { versionCode: 7, status: "completed" });
  assert.ok(play.calls.includes("POST br.com.x.app/edits/e1:commit"));
  assert.ok(!play.calls.some((c) => c.includes("changesNotSentForReview")));
});

test("a draft app is released as draft in a fresh edit", async () => {
  const play = fakePlay("Only releases with status draft may be created on draft app.");
  const result = await uploadRelease(play.client, options, () => {});
  assert.equal(result.status, "draft");
  assert.deepEqual(play.statuses, ["completed", "draft"]);
  assert.ok(play.calls.includes("DELETE br.com.x.app/edits/e1"));
});

test("any other refusal fails without a draft retry", async () => {
  const play = fakePlay("Version code 7 has already been used.");
  await assert.rejects(uploadRelease(play.client, options), /already been used/);
  assert.deepEqual(play.statuses, ["completed"]);
});
