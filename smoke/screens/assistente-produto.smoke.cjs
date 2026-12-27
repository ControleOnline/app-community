// fluxo: assistente-produto | tela: Assistente de produto (configuração + botão flutuante) — app-community#2141
// Opens the "Assistente de produto" settings, turns the floating button on for the app under test (ADMIN on
// dev/staging), reloads, opens the assistant from the floating button, types a code that matches no
// product and expects "Código não encontrado" with the code field kept. The button is turned off again
// at the end, so the company under test is left as it was (off by default).
const {screenSmoke} = require('../support/screen.cjs');

const APP_CHIP = process.env.SMOKE_ASSISTANT_APP_LABEL || 'Admin';
const UNKNOWN_CODE = 'SMOKE-ASSISTENTE-000';
const OPEN_BUTTON = 'Abrir o assistente de produto';
const SHOW_BUTTON = 'Mostrar botão';

async function waitSettings(page, expect) {
  await expect(page.getByText('Assistente de produto').first(), 'settings title').toBeVisible({timeout: 30000});
  await expect(page.getByText('O que o assistente mostra').first(), 'items section').toBeVisible({timeout: 30000});
}

async function selectApp(page, expect) {
  await page.getByText(new RegExp(`^${APP_CHIP}$`)).first().click();
  await page.waitForResponse(response => response.url().includes('/product-assistant/settings'), {timeout: 15000}).catch(() => {});
  await waitSettings(page, expect);
}

async function setShowButton(page, expect, on) {
  const toggle = page.getByRole('switch', {name: SHOW_BUTTON}).first();
  const checked = await toggle.isChecked().catch(async () => (await toggle.getAttribute('aria-checked')) === 'true');
  if (checked !== on) await toggle.click();
  const saved = page.waitForResponse(
    response => response.url().includes('/product-assistant/settings') && response.request().method() === 'PUT',
    {timeout: 15000},
  );
  await page.getByText(/^Salvar$/).first().click();
  const response = await saved;
  expect(response.status(), 'settings saved').toBe(200);
  await expect(page.getByText('Configuração salva').first()).toBeVisible();
}

screenSmoke({
  name: 'assistente-produto',
  title: 'Assistente de produto',
  route: '/product-assistant',
  ready: waitSettings,
  steps: [
    {
      name: 'configuracao',
      title: 'Configuração por empresa e aplicativo',
      run: async (page, expect) => {
        await selectApp(page, expect);
        await expect(page.getByText('Usuário pode fechar o assistente').first()).toBeVisible();
        await expect(page.getByText('Em estoque').first(), 'stock item listed').toBeVisible();
        await expect(page.getByText('Fornecedores').first(), 'suppliers item listed').toBeVisible();
        return true;
      },
    },
    {
      name: 'botao-flutuante',
      title: 'Botão flutuante ligado e consulta por código digitado',
      run: async (page, expect) => {
        await selectApp(page, expect);
        await setShowButton(page, expect, true);
        await page.reload({waitUntil: 'domcontentloaded'});
        const button = page.getByRole('button', {name: OPEN_BUTTON}).first();
        await expect(button, 'floating button shown once the company turned it on').toBeVisible({timeout: 30000});
        try {
          await button.click();
          // Where the device reports a camera (mobile), the reader opens on top of the sheet; headless it
          // explains the camera failed. Closing it leaves the sheet with the code field.
          const camera = page.getByText('Ler com a câmera').first();
          if (await camera.waitFor({state: 'visible', timeout: 5000}).then(() => true, () => false)) {
            await page.getByText(/^Fechar$/).last().click();
            await expect(camera).toBeHidden();
          }
          const field = page.getByLabel('Ou digite o código').first();
          await expect(field, 'code field always visible in the scanner').toBeVisible();
          await field.fill(UNKNOWN_CODE);
          const scanned = page.waitForResponse(response => response.url().includes('/product-assistant/scan'), {timeout: 15000});
          await field.press('Enter');
          expect((await scanned).status(), 'scan answered').toBe(200);
          await expect(page.getByText('Código não encontrado').first(), 'unknown code explained').toBeVisible();
          return true;
        } catch (error) {
          // Never leave the company under test with the button on.
          await page.goto('/product-assistant', {waitUntil: 'domcontentloaded'}).catch(() => {});
          await waitSettings(page, expect).then(() => selectApp(page, expect)).then(() => setShowButton(page, expect, false)).catch(() => {});
          throw error;
        }
      },
    },
    {
      name: 'desligar',
      title: 'Botão desligado de novo (estado padrão)',
      run: async (page, expect) => {
        await page.goto('/product-assistant', {waitUntil: 'domcontentloaded'});
        await waitSettings(page, expect);
        await selectApp(page, expect);
        await setShowButton(page, expect, false);
        await page.reload({waitUntil: 'domcontentloaded'});
        await waitSettings(page, expect);
        await expect(page.getByRole('button', {name: OPEN_BUTTON}), 'button gone when off').toHaveCount(0);
        return true;
      },
    },
  ],
});
