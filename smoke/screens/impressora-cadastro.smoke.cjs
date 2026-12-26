// fluxo: device-configuracao | tela: Cadastro de impressora (PrinterDeviceForm) — ui-common#285 (protótipo Design/UX)
// Opens "Nova impressora", checks the responsible device cards ("Este aparelho" first, app type in
// Portuguese, badge), then switches to Bluetooth: Porta TCP disappears, the other devices are locked and
// "Este aparelho" stays selected. Read-only: Salvar is pressed only with an empty address, so the form
// shows its inline error and nothing is created. The error names the Bluetooth address (ui-ppc#116).
const {screenSmoke} = require('../support/screen.cjs');

const RAW_TYPE = /\((MANAGER|ADMIN|DISPLAY|PDV|DEVICE|SHOP|POS)\)/;

screenSmoke({
  name: 'impressora-cadastro',
  title: 'Cadastro de impressora',
  route: '/printer-device-form',
  ready: async (page, expect) => {
    await expect(page.getByText('Aparelho responsável').first()).toBeVisible({timeout: 30000});
    await expect(page.getByLabel(/Carregando aparelhos da empresa/), 'company devices loaded').toHaveCount(0, {timeout: 30000});
  },
  steps: [
    {
      name: 'aparelho-responsavel',
      title: 'Aparelho responsável em cartões, "Este aparelho" primeiro',
      run: async (page, expect) => {
        const radios = page.getByRole('radio').filter({hasText: /Este aparelho/});
        await expect(radios.first(), '"Este aparelho" offered as responsible device').toBeVisible({timeout: 15000});
        await expect(
          radios.first().getByText(/Será cadastrado na empresa ao salvar|Cadastrado na empresa/),
          'badge on "Este aparelho"',
        ).toBeVisible();
        await expect(page.getByText(RAW_TYPE), 'app type shown in Portuguese, not (MANAGER)').toHaveCount(0);
        await expect(page.getByText('Porta TCP'), 'network printer shows Porta TCP').toBeVisible();
        // ui-common#285: borders come from theme tokens; a missing token makes RN web fall back to black.
        const usbChip = page.getByRole('radio').filter({hasText: 'USB no tablet'}).first();
        const chipBorder = await usbChip.evaluate(node => getComputedStyle(node).borderTopColor);
        expect(chipBorder, 'unselected chip border from the theme, not black').not.toBe('rgb(0, 0, 0)');
        const cardBorder = await radios.first().evaluate(node => getComputedStyle(node).borderTopColor);
        expect(cardBorder, 'responsible device card border from the theme, not black').not.toBe('rgb(0, 0, 0)');
        // ui-common#285 Design/UX: "Salvar impressora" text vs the primary it is painted on, WCAG >= 4.5:1.
        const ratio = await page.getByText('Salvar impressora').first().evaluate(node => {
          const rgb = value => (value.match(/[\d.]+/g) || []).map(Number);
          const lum = ([r, g, b]) =>
            [r, g, b]
              .map(v => v / 255)
              .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
              .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
          let bg = node;
          while (bg && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(bg).backgroundColor)) {
            bg = bg.parentElement;
          }
          const fg = lum(rgb(getComputedStyle(node).color));
          const back = lum(rgb(getComputedStyle(bg || document.body).backgroundColor));
          return (Math.max(fg, back) + 0.05) / (Math.min(fg, back) + 0.05);
        });
        expect(ratio, `"Salvar impressora" contrast ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
        return true;
      },
    },
    {
      name: 'bluetooth-fixa-este-aparelho',
      title: 'Bluetooth: responsável fixo em "Este aparelho"',
      run: async (page, expect) => {
        await page.getByRole('radio').filter({hasText: 'Bluetooth no tablet'}).first().click();
        await expect(page.getByText('Porta TCP'), 'Porta TCP only for network').toHaveCount(0);
        await expect(page.getByText(/Com Bluetooth ou USB, a impressora fica ligada a este aparelho/)).toBeVisible();
        const current = page.getByRole('radio').filter({hasText: /Este aparelho/}).first();
        await expect(current, '"Este aparelho" selected').toHaveAttribute('aria-checked', 'true');
        const others = page.getByRole('radio').filter({hasNotText: /Este aparelho|Bluetooth no tablet|USB no tablet|Rede \(IP\)/});
        const count = await others.count();
        for (let index = 0; index < count; index += 1) {
          await expect(others.nth(index), 'other devices locked with Bluetooth').toHaveAttribute('aria-disabled', 'true');
        }
        return true;
      },
    },
    {
      name: 'erro-sem-endereco',
      title: 'Salvar sem endereço mostra o erro na tela',
      run: async (page, expect) => {
        await page.getByText('Salvar impressora').first().click();
        const alert = page.getByRole('alert').first();
        await expect(alert, 'inline error banner').toBeVisible({timeout: 10000});
        // ui-ppc#116 Design/UX: with Bluetooth the error names the Bluetooth address, never "IP ou hostname".
        await expect(alert, 'error names the field on screen').toContainText('endereço Bluetooth (MAC)');
        await expect(alert, 'no IP/hostname wording for Bluetooth').not.toContainText('IP ou hostname');
        // ui-common#285 QA: the banner text uses the theme error token (--negative), not a fixed #991B1B.
        const colors = await alert.evaluate(node => {
          const probe = document.createElement('span');
          probe.style.color = 'var(--negative, #c10015)';
          document.body.appendChild(probe);
          const theme = getComputedStyle(probe).color;
          probe.remove();
          const text = node.lastElementChild || node;
          return {theme, text: getComputedStyle(text).color};
        });
        expect(colors.text, 'error text follows the theme error color').toBe(colors.theme);
        return true;
      },
    },
  ],
});
