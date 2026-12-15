/*
 * Pure helpers of the installable web app (PWA, app-community#1899). The web build is one document
 * root shared by every tenant domain, so the manifest is served per domain by the API
 * (GET /pwa/manifest.webmanifest?domain=<host>). Covered by src/tests/web/pwaManifest.test.js.
 */
const MANIFEST_PATH = '/pwa/manifest.webmanifest';
const SERVICE_WORKER_URL = '/firebase-messaging-sw.js';

const text = value => String(value ?? '').trim();

/** URL of the manifest of this host on the API ('' when the API or the host is unknown). */
const manifestUrlFor = (apiEntrypoint, host) => {
  const api = text(apiEntrypoint).replace(/\/+$/, '');
  const domain = text(host).toLowerCase();
  if (!/^https?:\/\//i.test(api) || !domain) return '';
  return `${api}${MANIFEST_PATH}?domain=${encodeURIComponent(domain)}`;
};

const iconArea = icon => {
  const sizes = text(icon?.sizes).split(/\s+/).map(size => size.split('x').map(Number));
  return Math.max(0, ...sizes.map(([width, height]) => (width || 0) * (height || 0)));
};

/**
 * Head values taken from a manifest, or null when the response is not a usable manifest (then the
 * page keeps no manifest at all instead of installing with another brand).
 */
const headFromManifest = manifest => {
  const name = text(manifest?.name);
  if (!name) return null;
  const icons = Array.isArray(manifest?.icons) ? manifest.icons.filter(icon => text(icon?.src)) : [];
  const largest = icons.reduce((best, icon) => (!best || iconArea(icon) > iconArea(best) ? icon : best), null);
  return {
    name,
    shortName: text(manifest?.short_name) || name,
    themeColor: text(manifest?.theme_color),
    touchIcon: text(largest?.src),
  };
};

module.exports = {MANIFEST_PATH, SERVICE_WORKER_URL, headFromManifest, manifestUrlFor};
