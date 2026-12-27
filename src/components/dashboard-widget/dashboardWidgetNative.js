// Thin wrapper over the Android DashboardWidget native module (withDashboardWidget config plugin).
// Every call is a no-op where the module does not exist (web, iOS, other app types, Expo Go).
import {NativeModules, Platform} from 'react-native';

const nativeModule = Platform.OS === 'android' ? NativeModules.DashboardWidget : null;

const call = (name, ...args) => {
  const fn = nativeModule?.[name];
  if (typeof fn !== 'function') return Promise.resolve(null);
  return Promise.resolve(fn(...args)).catch(() => null);
};

// Saving must report a failure to the page (e.g. the widget was removed meanwhile): the rejection keeps
// the native error code (DASHBOARD_WIDGET_NOT_FOUND, DASHBOARD_WIDGET_CONFIG_FAILED) for a translated text.
const callStrict = (name, ...args) => {
  const fn = nativeModule?.[name];
  if (typeof fn !== 'function') return Promise.reject(Object.assign(new Error('unsupported'), {code: 'DASHBOARD_WIDGET_UNSUPPORTED'}));
  return Promise.resolve(fn(...args));
};

export const dashboardWidgetSupported = Boolean(nativeModule);
// The token is handed to the native module, which keeps it encrypted with an Android Keystore key.
export const setWidgetSession = session => call('setSession', session);
export const clearWidgetSession = () => call('clearSession');
export const saveWidgetConfig = (appWidgetId, config) => callStrict('saveWidgetConfig', Number(appWidgetId), JSON.stringify(config));
export const getWidgetConfig = appWidgetId => call('getWidgetConfig', Number(appWidgetId));
export const cancelWidgetConfig = appWidgetId => call('cancelWidgetConfig', Number(appWidgetId));
export const consumeWidgetLaunch = () => call('consumePendingLaunch');
export const refreshWidgets = () => call('refreshAll');
