#!/usr/bin/env node
// Last resort of the Android Play upload (app-community#2258), used when both r0adkll attempts failed.
// r0adkll always sends changesNotSentForReview, and Play refuses the parameter for some apps: here
// edits.commit goes without it. An app still in draft on Play only takes draft releases, so that
// refusal is retried once with status=draft (someone then rolls it out in the Play Console).
//
// Env: PLAY_SERVICE_ACCOUNT, PACKAGE_NAME, PLAY_TRACK, PLAY_STATUS, AAB_PATH.
"use strict";

const fs = require("node:fs");
const { parseServiceAccount, playClient } = require("./promote-play-releases.cjs");

const DRAFT_APP = /only releases with status draft/i;

async function uploadOnce(client, { packageName, track, status, bundle }) {
  const editId = (await client.call("POST", `${packageName}/edits`, {})).id;
  let committed = false;
  try {
    const { versionCode } = await client.uploadBundle(packageName, editId, bundle);
    await client.call("PUT", `${packageName}/edits/${editId}/tracks/${track}`, {
      track,
      releases: [{ versionCodes: [String(versionCode)], status }],
    });
    await client.call("POST", `${packageName}/edits/${editId}:commit`);
    committed = true;
    return { versionCode, status };
  } finally {
    if (!committed) await client.call("DELETE", `${packageName}/edits/${editId}`).catch(() => {});
  }
}

async function uploadRelease(client, options, log = console.log) {
  try {
    return await uploadOnce(client, options);
  } catch (e) {
    if (options.status === "draft" || !DRAFT_APP.test(e.message)) throw e;
    log(`::warning::${options.packageName} is still a draft app on Play: releasing as draft. Finish the app setup and roll it out in the Play Console.`);
    return uploadOnce(client, { ...options, status: "draft" });
  }
}

module.exports = { uploadRelease };

if (require.main === module) {
  const env = process.env;
  Promise.resolve().then(async () => {
    const sa = parseServiceAccount(env.PLAY_SERVICE_ACCOUNT);
    if (!sa) throw new Error("PLAY_SERVICE_ACCOUNT is empty");
    const result = await uploadRelease(playClient(sa), {
      packageName: env.PACKAGE_NAME,
      track: env.PLAY_TRACK,
      status: env.PLAY_STATUS,
      bundle: fs.readFileSync(env.AAB_PATH),
    });
    console.log(`Play ${env.PACKAGE_NAME} [${env.PLAY_TRACK}] committed versionCode ${result.versionCode} status=${result.status}`);
  }).catch((e) => {
    console.log(`::error::${e.message}`);
    process.exitCode = 1;
  });
}
