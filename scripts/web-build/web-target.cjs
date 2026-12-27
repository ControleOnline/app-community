// Web build target per environment, used by the Cloudflare Pages build.
// Mirrors the "1 · Configure" job of .github/workflows/deploy.yml and the
// inputs that the web job passes to web-export-deploy (app-community#2142).
// src/tests/workflows/cloudflarePagesBuild.test.js runs the real configure step
// and fails when the two drift, so change both together.
const TARGETS = {
  dev: {api: 'https://d.controleonline.com', socket: 'wss://wss.d.controleonline.com', zoom: '100'},
  staging: {api: 'https://s.controleonline.com', socket: 'wss://wss.s.controleonline.com', zoom: '100'},
  // Empty zoom: env.local.sample decides, as in the GitHub master build.
  master: {api: 'https://api.controleonline.com', socket: 'wss://api.controleonline.com', zoom: ''},
};

function resolveWebTarget(env = process.env) {
  const name = String(env.CO_WEB_ENV || '').trim();
  const base = TARGETS[name];
  if (!base) throw new Error(`CO_WEB_ENV must be one of ${Object.keys(TARGETS).join('|')} (got "${name}")`);
  const domain = String(env.CO_APP_DOMAIN || '').trim().replace(/\/$/, '');
  if (!/^https:\/\/[A-Za-z0-9.-]+$/.test(domain)) throw new Error(`CO_APP_DOMAIN must be the public https origin of the site (got "${domain}")`);
  const master = name === 'master';
  return {
    env: name,
    domain,
    // GitHub reads vars.APP_API_ENTRYPOINT / vars.APP_SOCKET only on master.
    api: (master && String(env.APP_API_ENTRYPOINT || '').trim()) || base.api,
    socket: (master && String(env.APP_SOCKET || '').trim()) || base.socket,
    zoom: base.zoom,
    // deploy.yml web job: master → vars.MANAGER_LAYOUT || 'legacy'; dev/staging → 'modern'.
    managerLayout: master ? (String(env.MANAGER_LAYOUT || '').trim() || 'legacy') : 'modern',
  };
}

module.exports = {TARGETS, resolveWebTarget};
