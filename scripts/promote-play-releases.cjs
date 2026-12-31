#!/usr/bin/env node
// Promotes, on Google Play, the newest release of the internal track to the production track
// (same AAB, no rebuild) for the Controle Online apps of the Android deploy (app-community#2427).
// Jagunços apps (br.com.jaguncos.*) and apps with publish_play=false (Menu, Marketing) are not here.
//
// Env: PLAY_SERVICE_ACCOUNT (main account), PLAY_SERVICE_ACCOUNT_LAVEGO_SHOP[_ALT] (com.lavego.shop),
//      PACKAGES (optional comma list), DRY_RUN ("true" by default), GITHUB_STEP_SUMMARY.
// Credentials are read from env only (base64 like deploy.yml, or raw JSON), never written or printed.
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");

const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
const UPLOAD_API = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications";
const SCOPE = "https://www.googleapis.com/auth/androidpublisher";

// Same packages the `android` job of deploy.yml publishes to Play (package_prefix com.controleonline).
const APPS = [
  { packageName: "com.controleonline.act", displayName: "Act", account: "main" },
  { packageName: "com.controleonline.checkout", displayName: "Checkout", account: "main" },
  { packageName: "com.controleonline.crm", displayName: "CRM", account: "main" },
  { packageName: "com.controleonline.delivery", displayName: "Delivery", account: "main" },
  { packageName: "com.controleonline.manager", displayName: "Gestor", account: "main" },
  { packageName: "com.controleonline.pos", displayName: "PDV", account: "main" },
  { packageName: "com.controleonline.ppc", displayName: "PCP", account: "main" },
  { packageName: "com.controleonline.service", displayName: "Service", account: "main" },
  { packageName: "com.lavego.shop", displayName: "Lave-Go Shop", account: "lavego_shop" },
];

function parseServiceAccount(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  let json;
  try {
    json = JSON.parse(text.startsWith("{") ? text : Buffer.from(text, "base64").toString("utf8"));
  } catch {
    throw new Error("service account is neither JSON nor base64 JSON");
  }
  if (!json.client_email || !json.private_key) throw new Error("service account lacks client_email/private_key");
  return json;
}

function resolveApps(input, apps = APPS) {
  const wanted = String(input || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!wanted.length) return apps.slice();
  const unknown = wanted.filter((p) => !apps.some((a) => a.packageName === p));
  if (unknown.length) throw new Error(`packages outside the promotion list: ${unknown.join(", ")}`);
  return apps.filter((a) => wanted.includes(a.packageName));
}

const maxCode = (release) => Math.max(0, ...(release.versionCodes || []).map(Number));

// Newest release of a track = the one with the highest versionCode (draft or completed).
function newestRelease(track) {
  const releases = (track && track.releases) || [];
  return releases.filter((r) => (r.versionCodes || []).length)
    .sort((a, b) => maxCode(b) - maxCode(a))[0] || null;
}

function productionRelease(internal) {
  const release = { versionCodes: internal.versionCodes.map(String), status: "completed" };
  if (internal.name) release.name = internal.name;
  if (internal.releaseNotes && internal.releaseNotes.length) release.releaseNotes = internal.releaseNotes;
  return release;
}

const describe = (r) => (r ? `${r.name || "-"} versionCodes=${(r.versionCodes || []).join(",")} status=${r.status}` : "none");

function signJwt(sa, now = Math.floor(Date.now() / 1000)) {
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const aud = sa.token_uri || "https://oauth2.googleapis.com/token";
  const body = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.client_email, scope: SCOPE, aud, iat: now, exp: now + 3600 })}`;
  return `${body}.${crypto.createSign("RSA-SHA256").update(body).sign(sa.private_key).toString("base64url")}`;
}

function playClient(sa, fetchImpl = fetch) {
  let token = null;
  async function send(method, url, path, contentType, body) {
    if (!token) {
      const res = await fetchImpl(sa.token_uri || "https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signJwt(sa) }).toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.access_token) throw new Error(`OAuth token refused: HTTP ${res.status} ${data.error || ""} ${data.error_description || ""}`.trim());
      token = data.access_token;
    }
    const res = await fetchImpl(url, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": contentType },
      body,
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
    if (!res.ok) {
      const err = new Error(`${method} ${path.replace(/^[^/]+\/?/, "") || "edits"}: HTTP ${res.status} ${(data.error && data.error.message) || data.raw || ""}`.trim());
      err.status = res.status;
      throw err;
    }
    return data;
  }
  const call = (method, path, body) =>
    send(method, `${API}/${path}`, path, "application/json", body === undefined ? undefined : JSON.stringify(body));
  const uploadBundle = (pkg, editId, bytes) => {
    const path = `${pkg}/edits/${editId}/bundles`;
    return send("POST", `${UPLOAD_API}/${path}?uploadType=media`, path, "application/octet-stream", bytes);
  };
  return { call, uploadBundle };
}

async function readTrack(client, pkg, editId, track) {
  try {
    return await client.call("GET", `${pkg}/edits/${editId}/tracks/${track}`);
  } catch (e) {
    if (e.status === 404) return { track, releases: [] };
    throw e;
  }
}

async function promoteOnce(client, pkg, { dryRun, changesNotSentForReview }) {
  const editId = (await client.call("POST", `${pkg}/edits`, {})).id;
  let committed = false;
  try {
    const internal = newestRelease(await readTrack(client, pkg, editId, "internal"));
    const production = newestRelease(await readTrack(client, pkg, editId, "production"));
    const base = { internal, productionBefore: production };
    if (!internal) return { ...base, result: "skipped", detail: "no release on the internal track" };
    if (production && production.status === "completed" && maxCode(production) >= maxCode(internal)) {
      return { ...base, result: "skipped", detail: "production already has this version or a newer one" };
    }
    const release = productionRelease(internal);
    if (dryRun) return { ...base, result: "dry-run", detail: `would set production to ${describe(release)}` };
    const updated = await client.call("PUT", `${pkg}/edits/${editId}/tracks/production`, { track: "production", releases: [release] });
    const query = changesNotSentForReview ? "?changesNotSentForReview=true" : "";
    await client.call("POST", `${pkg}/edits/${editId}:commit${query}`);
    committed = true;
    const after = newestRelease(updated);
    return { ...base, result: "promoted", productionAfter: after, detail: `production ${describe(after)}${query ? " (changesNotSentForReview)" : ""}` };
  } finally {
    if (!committed) await client.call("DELETE", `${pkg}/edits/${editId}`).catch(() => {});
  }
}

// Play flips between demanding and refusing changesNotSentForReview (deploy.yml / app-community#1491):
// on a failed commit, retry once with a fresh edit and the opposite value.
async function promoteApp(client, pkg, { dryRun }) {
  try {
    return await promoteOnce(client, pkg, { dryRun, changesNotSentForReview: false });
  } catch (first) {
    if (dryRun || !/:commit/.test(first.message)) throw first;
    try {
      return await promoteOnce(client, pkg, { dryRun, changesNotSentForReview: true });
    } catch (second) {
      second.message = `${first.message} | retry with changesNotSentForReview=true: ${second.message}`;
      throw second;
    }
  }
}

async function run(env = process.env, { fetchImpl = fetch, log = console.log } = {}) {
  const dryRun = String(env.DRY_RUN ?? "true").toLowerCase() !== "false";
  const apps = resolveApps(env.PACKAGES);
  const accounts = {
    main: [env.PLAY_SERVICE_ACCOUNT],
    lavego_shop: [env.PLAY_SERVICE_ACCOUNT_LAVEGO_SHOP, env.PLAY_SERVICE_ACCOUNT_LAVEGO_SHOP_ALT],
  };
  log(`Play promotion internal -> production (${dryRun ? "DRY RUN" : "LIVE"}): ${apps.map((a) => a.packageName).join(", ")}`);
  const results = [];
  for (const app of apps) {
    const candidates = accounts[app.account].filter((raw) => String(raw || "").trim());
    let outcome = null;
    let lastError = candidates.length ? null : new Error(`no service account configured for ${app.account}`);
    for (const raw of candidates) {
      try {
        outcome = await promoteApp(playClient(parseServiceAccount(raw), fetchImpl), app.packageName, { dryRun });
        break;
      } catch (e) {
        lastError = e;
        // Only another credential can fix an auth/permission refusal.
        if (!(e.status === 401 || e.status === 403 || /OAuth|service account/.test(e.message))) break;
      }
    }
    const row = outcome ? { ...app, ...outcome } : { ...app, result: "error", detail: lastError.message };
    results.push(row);
    log(`${app.packageName} | internal: ${describe(row.internal)} | production: ${describe(row.productionBefore)} | ${row.result}: ${row.detail}`);
  }
  if (env.GITHUB_STEP_SUMMARY) {
    const lines = [`## Play internal -> production (${dryRun ? "dry run" : "live"})`, "", "| App | Package | Internal | Production (before) | Result |", "|---|---|---|---|---|"];
    for (const r of results) lines.push(`| ${r.displayName} | ${r.packageName} | ${describe(r.internal)} | ${describe(r.productionBefore)} | ${r.result}: ${String(r.detail).replace(/\|/g, "/")} |`);
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
  }
  return results;
}

module.exports = { APPS, parseServiceAccount, resolveApps, newestRelease, productionRelease, signJwt, playClient, promoteApp, run };

if (require.main === module) {
  run().then((results) => {
    const failed = results.filter((r) => r.result === "error");
    if (failed.length) {
      console.log(`::error::${failed.length} app(s) failed: ${failed.map((r) => r.packageName).join(", ")}`);
      process.exitCode = 1;
    }
  }).catch((e) => {
    console.log(`::error::${e.message}`);
    process.exitCode = 1;
  });
}
