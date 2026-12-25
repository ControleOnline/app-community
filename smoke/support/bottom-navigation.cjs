// MANAGER bottom menu (ui-common RuntimeBottomNavigationBar, testID "bottom-navigation").
// Screens outside the menu (stock, products, orders) must leave every item unselected;
// "Oportunidades" is only active on CRM routes (ui-common#305). The item's selected state
// is rendered by react-native-web as aria-selected. Passes when the menu is not rendered.
async function expectNoBottomNavigationItemSelected(page, expect) {
  const dock = page.locator('[data-testid="bottom-navigation"]');
  await expect(dock.locator('[aria-selected="true"]')).toHaveCount(0);
}

module.exports = {expectNoBottomNavigationItemSelected};
