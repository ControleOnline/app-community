// Shared screen smoke: open one route, wait until it is usable, capture it and report
// console errors, failed API calls and suspicious texts (raw keys, English, missing accents).
const fs = require('fs');
const path = require('path');
const {test, expect} = require('playwright/test');
const {resultsDir} = require('./env.cjs');
const {findTextIssues} = require('./text-checks.cjs');

const NO_SESSION = {cookies: [], origins: []};
const strictText = process.env.SMOKE_STRICT_TEXT === '1';

function collectRuntimeIssues(page) {
  const issues = {consoleErrors: [], pageErrors: [], failedRequests: []};
  page.on('console', message => {
    if (message.type() === 'error') issues.consoleErrors.push(message.text().slice(0, 500));
  });
  page.on('pageerror', error => issues.pageErrors.push(String(error && error.message).slice(0, 500)));
  page.on('response', response => {
    const status = response.status();
    if (status >= 400 && ['fetch', 'xhr'].includes(response.request().resourceType())) {
      issues.failedRequests.push(`${status} ${response.request().method()} ${response.url().split('?')[0]}`);
    }
  });
  return issues;
}

async function waitForScreen(page, ready) {
  await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
  // Loading indicators must disappear before the capture.
  await page
    .locator('[role="progressbar"]:visible')
    .first()
    .waitFor({state: 'hidden', timeout: 30000})
    .catch(() => {});
  if (ready) await ready(page, expect);
  await page.waitForTimeout(800);
}

/**
 * Declares one screen smoke.
 * @param {object} screen
 * @param {string} screen.name     file-friendly name, used in the capture file names
 * @param {string} screen.route    Manager route, e.g. '/marketplace-integration-page?providerKey=mercadolivre'
 * @param {string} [screen.title]  human title for the report
 * @param {boolean} [screen.public] true for screens opened without a session (sign-in)
 * @param {Function} [screen.ready] async (page, expect) => {} asserting the screen is usable
 */
function screenSmoke(screen) {
  test.describe(screen.title || screen.name, () => {
    if (screen.public) test.use({storageState: NO_SESSION});

    test(`${screen.name} renders`, async ({page}, testInfo) => {
      const issues = collectRuntimeIssues(page);
      await page.goto(screen.route, {waitUntil: 'domcontentloaded'});
      await waitForScreen(page, screen.ready);

      if (!screen.public) {
        await expect(page.locator('input[type="password"]'), 'session lost: the sign-in screen opened').toHaveCount(0);
      }

      const capturesDir = path.join(resultsDir, 'screens');
      fs.mkdirSync(capturesDir, {recursive: true});
      const base = `${screen.name}--${testInfo.project.name}`;
      const capture = path.join(capturesDir, `${base}.png`);
      await page.screenshot({path: capture, fullPage: true});
      await testInfo.attach('screen', {path: capture, contentType: 'image/png'});

      const text = await page.locator('body').innerText();
      const report = {
        screen: screen.name,
        title: screen.title || screen.name,
        project: testInfo.project.name,
        url: page.url().replace(/([?&](token|api[-_]?key)=)[^&]+/gi, '$1***'),
        capture: path.relative(resultsDir, capture),
        textIssues: findTextIssues(text),
        ...issues,
      };
      fs.writeFileSync(path.join(capturesDir, `${base}.json`), JSON.stringify(report, null, 2));
      await testInfo.attach('report', {body: JSON.stringify(report, null, 2), contentType: 'application/json'});

      expect(report.pageErrors, 'uncaught runtime errors on the screen').toEqual([]);
      if (strictText) {
        expect(report.textIssues, 'untranslated or unaccented texts (SMOKE_STRICT_TEXT=1)').toEqual([]);
      }
    });
  });
}

module.exports = {screenSmoke};
