import {ACT_I18N} from './i18n';

// Fixed On Act navigation; back-end menus (none yet) never replace these four tabs.
export const ACT_TABS = Object.freeze([
  {route: 'HomePage', icon: 'home-heart', label: ACT_I18N.tabHome},
  {route: 'ActServicesSearchPage', icon: 'magnify', label: ACT_I18N.tabServices},
  {route: 'ActPersonalMedicalPage', icon: 'card-account-details-outline', label: ACT_I18N.tabPersonal},
  {route: 'ProfilePage', icon: 'account-circle-outline', label: ACT_I18N.tabProfile},
]);

export const ACT_TAB_ROUTES = new Set(ACT_TABS.map(tab => tab.route));

export const isActTabRoute = routeName => ACT_TAB_ROUTES.has(routeName);
