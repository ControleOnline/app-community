// Logs in once with the test user and stores the session (storageState) reused by every screen.
// Credentials: SMOKE_ADMIN_USERNAME + SMOKE_ADMIN_PASSWORD, or PLAYWRIGHT_SESSION_JSON
// ({"username","password"} or a Playwright storageState). Missing credentials fail explicitly.
const fs = require('fs');
const path = require('path');
const {chromium} = require('playwright');
const {resolveBaseUrl, readCredentials, authStatePath} = require('./env.cjs');

const TRANSLATION_KEY = /translat/i;

function sessionFromJson() {
  const raw = String(process.env.PLAYWRIGHT_SESSION_JSON || '').trim();
  if (!raw) return {};
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('PLAYWRIGHT_SESSION_JSON is not valid JSON.');
  }
  if (parsed && parsed.username && parsed.password) {
    return {credentials: {username: String(parsed.username), password: String(parsed.password)}};
  }
  if (parsed && Array.isArray(parsed.origins)) return {storageState: parsed};
  throw new Error('PLAYWRIGHT_SESSION_JSON must hold {"username","password"} or a Playwright storageState.');
}

// Fresh translations on every run: cached dictionaries would hide missing keys.
function dropTranslationCache(state) {
  return {
    ...state,
    origins: (state.origins || []).map(origin => ({
      ...origin,
      localStorage: (origin.localStorage || []).filter(item => !TRANSLATION_KEY.test(item.name)),
    })),
  };
}

async function uiLogin(baseURL, credentials) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({locale: 'pt-BR', viewport: {width: 1440, height: 900}});
    const page = await context.newPage();
    await page.goto(`${baseURL}/`, {waitUntil: 'domcontentloaded'});
    const password = page.locator('input[type="password"]').first();
    await password.waitFor({state: 'visible', timeout: 60000});
    await page.locator('input:not([type="password"]):visible').first().fill(credentials.username);
    await password.fill(credentials.password);
    // The form submits on the "Entrar" button (Enter does not submit on React Native Web).
    await page.getByText('Entrar', {exact: true}).first().click();
    try {
      await page.waitForFunction(() => !!window.localStorage.getItem('session'), null, {timeout: 60000});
    } catch {
      throw new Error('Login did not leave the sign-in screen (check the test user credentials and the API).');
    }
    await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
    return await context.storageState();
  } finally {
    await browser.close();
  }
}

module.exports = async () => {
  const baseURL = resolveBaseUrl();
  const fromJson = sessionFromJson();
  const credentials = readCredentials() || fromJson.credentials;
  let state = fromJson.storageState && !credentials ? fromJson.storageState : null;
  if (!state) {
    if (!credentials) {
      throw new Error(
        'Screen smokes need the test user: set SMOKE_ADMIN_USERNAME and SMOKE_ADMIN_PASSWORD (or PLAYWRIGHT_SESSION_JSON).',
      );
    }
    state = await uiLogin(baseURL, credentials);
  }
  fs.mkdirSync(path.dirname(authStatePath), {recursive: true});
  fs.writeFileSync(authStatePath, JSON.stringify(dropTranslationCache(state)), {mode: 0o600});
};
