// Stock screens (ui-products#76): the Locais and Saldos smokes need at least one stock location in the
// tenant of the smoke user. When the tenant has none ("0 locais"), create one through the real
// "Novo local" form, once; a tenant that already has locations is never changed.
const SMOKE_LOCATION_NAME = 'Smoke estoque';

const locationCount = async page => {
  const label = page.getByText(/^\d+ (local|locais)\b/).first();
  await label.waitFor({state: 'visible', timeout: 30000});
  const text = (await label.innerText()).trim();
  return Number(text.split(' ')[0].replace(/\D/g, '')) || 0;
};

/** Ensures the Locais screen (already open) lists at least one location; returns the count before. */
async function ensureStockLocation(page, expect) {
  const before = await locationCount(page);
  if (before > 0) return before;
  await createLocation(page, expect, {name: SMOKE_LOCATION_NAME, radio: 'Interno'});
  return before;
}

const locationOpener = (page, name) => page.getByRole('button', {name: `Abrir saldos de ${name}`}).first();

/** Creates one location through the real "Novo local" form and waits for its row/card. */
async function createLocation(page, expect, {name, radio}) {
  await page.getByRole('button', {name: 'Novo local'}).first().click();
  await expect(page.getByRole('radiogroup', {name: 'Tipo'}).first()).toBeVisible({timeout: 15000});
  await page.getByLabel('Nome do local').first().fill(name);
  // The type labels are translated: wait for the pt-BR name rather than the raw key.
  await page.getByRole('radiogroup', {name: 'Tipo'}).first().getByRole('radio', {name: radio}).click({timeout: 30000});
  await page.getByRole('button', {name: 'Salvar'}).first().click();
  // The "Local salvo." toast is short-lived; the new row/card is the durable proof.
  await expect(locationOpener(page, name)).toBeVisible({timeout: 30000});
}

/**
 * Ensures the Locais screen lists a location named `name` (ui-products#79: one location per type the
 * screen must tell apart); creates it with the `radio` type only when it is missing.
 */
async function ensureTypedLocation(page, expect, {name, radio}) {
  await locationCount(page);
  if (await locationOpener(page, name).count()) return false;
  await createLocation(page, expect, {name, radio});
  return true;
}

/** First "Abrir saldos de …" control: the card on the phone, the location name cell on desktop. */
const firstLocationOpener = page => page.getByRole('button', {name: /^Abrir saldos de /}).first();

/**
 * Headers, filter options and the grid empty text come from the translations: none of these formatted
 * keys may stay on screen once it settles (QA on ui-products#76). The translations may arrive after
 * the first render, so each check waits for the text to go away.
 */
async function expectNoRawStockTexts(page, expect, raws) {
  for (const raw of ['Empty', 'Items', ...raws]) {
    // Visible only: DefaultTable stays mounted (hidden) under the empty card and keeps its own text.
    // A RegExp entry catches a key inside a longer text (e.g. "0 Unit Products").
    const locator = raw instanceof RegExp ? page.getByText(raw) : page.getByText(raw, {exact: true});
    await expect(locator.filter({visible: true})).toHaveCount(0, {timeout: 15000});
  }
}

module.exports = {SMOKE_LOCATION_NAME, ensureStockLocation, ensureTypedLocation, expectNoRawStockTexts, firstLocationOpener};
