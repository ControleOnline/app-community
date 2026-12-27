/*
 * Keeps the Android home-screen widget in step with the app (app-community#2253):
 * - login / company switch / translations loaded: hands the native module what it needs to read the batch summary with
 *   the app closed (token kept encrypted natively, never logged); logout clears it;
 * - app back to the foreground: refreshes the widgets;
 * - a widget tap or "add widget" opens the matching screen (catalog route or the configuration page).
 */
import {useEffect} from 'react';
import {AppState} from 'react-native';
import {useStore} from '@store';
import {env as APP_ENV} from '@env';
import {api} from '@controleonline/ui-common/src/api';
import {resolveApiEntryPoint} from '@controleonline/ui-common/src/utils/apiEntryPoint';
import {resolveAppDomain} from '@controleonline/ui-common/src/utils/appDomain';
import {deviceTimezone} from './dashboardWidgetModel';
import {nativeWidgetTexts} from './dashboardWidgetTexts';
import {nativeAccent} from './dashboardWidgetPalette';
import {
  clearWidgetSession,
  consumeWidgetLaunch,
  dashboardWidgetSupported,
  refreshWidgets,
  setWidgetSession,
} from './dashboardWidgetNative';

export const WIDGET_CONFIG_ROUTE = 'DashboardWidgetConfigPage';

export default function useDashboardWidgetSync(navigation) {
  const {isLogged} = useStore('auth').getters;
  const {currentCompany} = useStore('people').getters;
  const {colors} = useStore('theme').getters;
  const companyId = currentCompany?.id || null;
  const companyLabel = currentCompany?.alias || currentCompany?.name || '';
  const primary = nativeAccent(colors);
  // Re-send the session when translations arrive, so the widget texts follow the app language.
  const translateGetters = useStore('translate')?.getters || {};
  const texts = JSON.stringify(nativeWidgetTexts());

  useEffect(() => {
    if (!dashboardWidgetSupported) return undefined;
    let current = true;
    (async () => {
      const token = isLogged ? await api.getToken() : '';
      if (!current) return;
      if (!token) {
        clearWidgetSession();
        return;
      }
      setWidgetSession({
        apiBaseUrl: resolveApiEntryPoint(APP_ENV.API_ENTRYPOINT),
        appDomain: resolveAppDomain(APP_ENV.DOMAIN),
        htaccessUser: APP_ENV.HTACCESS_USER || '',
        htaccessPassword: APP_ENV.HTACCESS_PASSWORD || '',
        token,
        timezone: deviceTimezone(),
        currentCompanyId: companyId ? Number(companyId) : 0,
        currentCompanyLabel: companyLabel,
        accentColor: primary,
        // Translated widget texts (the widget cannot reach the translator with the app closed).
        texts,
      });
    })();
    return () => {
      current = false;
    };
  }, [isLogged, companyId, companyLabel, primary, texts, translateGetters.messages]);

  useEffect(() => {
    if (!dashboardWidgetSupported || !navigation) return undefined;
    const openPendingLaunch = async () => {
      // Logged out: keep the request; the widget itself shows "toque para entrar".
      if (!isLogged) return;
      const launch = await consumeWidgetLaunch();
      if (!launch) return;
      const routeNames = navigation.getState?.()?.routeNames || [];
      if (launch.action === 'configure' && launch.appWidgetId) {
        navigation.navigate(WIDGET_CONFIG_ROUTE, {appWidgetId: Number(launch.appWidgetId)});
      } else if (launch.action === 'open' && launch.route && routeNames.includes(launch.route)) {
        navigation.navigate(launch.route);
      }
    };
    openPendingLaunch();
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      openPendingLaunch();
      if (isLogged) refreshWidgets();
    });
    return () => subscription.remove();
  }, [navigation, isLogged]);
}
