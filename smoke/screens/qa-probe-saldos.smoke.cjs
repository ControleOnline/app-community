const {test, expect} = require('playwright/test');
test('probe saldos translations', async ({page}, testInfo) => {
  const log = [];
  page.on('request', r => { if (r.url().includes('/translates')) log.push(`REQ ${r.method()} ${r.url().split('?')[0]} ${String(r.postData() || '').slice(0, 300)}`); });
  page.on('response', async r => { if (r.url().includes('/translates')) { let b=''; try { b = (await r.text()).slice(0, 200); } catch (e) {} log.push(`RES ${r.status()} ${r.url().split('?')[0]} ${b}`); } });
  await page.goto('/inventories-page', {waitUntil: 'domcontentloaded'});
  const opener = page.getByRole('button', {name: /^Abrir saldos de /}).first();
  await expect(opener).toBeVisible({timeout: 60000});
  log.push('---- open saldos');
  await opener.click();
  await page.waitForTimeout(20000);
  const body = await page.locator('body').innerText();
  log.push('BODY: ' + body.slice(0, 600).replace(/\n/g, ' | '));
  require('fs').writeFileSync(require('path').join(process.env.SMOKE_RESULTS_DIR, `probe-${testInfo.project.name}.log`), log.join('\n'));
});
