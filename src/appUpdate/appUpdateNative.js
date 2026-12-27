/*
 * Bridge to the AppUpdate native module (withInAppUpdates.js, Google Play In-App Updates,
 * app-community#2258). Every call is safe without the module (web, iOS, an old build): it answers
 * "not supported" and the gate falls back to the Play Store page.
 */
import {Linking, NativeEventEmitter, NativeModules, Platform} from 'react-native';
import {storeUrls} from './appUpdatePolicy';

const PLAY_STORE_INSTALLER = 'com.android.vending';
const RESULT_OK = -1;

const nativeModule = () => (Platform.OS === 'android' ? NativeModules?.AppUpdate || null : null);

export const isNativeUpdateSupported = () => !!nativeModule();

/** {packageName, versionName} of the installed build, or null without the module. */
export const getNativeAppInfo = async () => {
  const module = nativeModule();
  if (!module?.getAppInfo) return null;
  try {
    return (await module.getAppInfo()) || null;
  } catch {
    return null;
  }
};

/** 'play' when installed by the Play Store (production or internal testing), 'sideload' otherwise. */
export const resolveInstallChannel = async () => {
  if (Platform.OS === 'web') return 'web';
  const module = nativeModule();
  if (!module?.getInstallSource) return 'unknown';
  try {
    const source = await module.getInstallSource();
    return source === PLAY_STORE_INSTALLER ? 'play' : 'sideload';
  } catch {
    return 'unknown';
  }
};

/** Play's own view of this install: {available, downloaded, flexibleAllowed, immediateAllowed}. */
export const checkStoreUpdate = async () => {
  const module = nativeModule();
  if (!module?.checkUpdate) return null;
  try {
    return await module.checkUpdate();
  } catch {
    return null;
  }
};

/**
 * Starts the Play flow. 'started' (flexible download running / immediate screen shown and accepted),
 * 'canceled' by the user, or 'unsupported' (no module, not a Play install, type not allowed).
 */
export const startStoreUpdate = async ({immediate}) => {
  const module = nativeModule();
  if (!module?.startUpdate) return 'unsupported';
  try {
    const code = await module.startUpdate(!!immediate);
    if (code === RESULT_OK) return 'started';
    return code === 0 ? 'canceled' : 'failed';
  } catch (error) {
    const code = String(error?.code || '');
    return code === 'APP_UPDATE_UNAVAILABLE' || code === 'APP_UPDATE_NOT_ALLOWED' ? 'unsupported' : 'failed';
  }
};

export const completeStoreUpdate = async () => {
  const module = nativeModule();
  if (!module?.completeUpdate) return false;
  try {
    await module.completeUpdate();
    return true;
  } catch {
    return false;
  }
};

/** Download progress of the flexible flow; returns the unsubscribe function. */
export const subscribeStoreUpdate = listener => {
  const module = nativeModule();
  if (!module) return () => {};
  const emitter = new NativeEventEmitter(module);
  const subscription = emitter.addListener('AppUpdateStatus', listener);
  return () => subscription?.remove?.();
};

/** Manual path: the app page in the Play Store app, or in the browser. */
export const openStorePage = async packageName => {
  if (!packageName) return false;
  const urls = storeUrls(packageName);
  try {
    await Linking.openURL(urls.market);
    return true;
  } catch {
    try {
      await Linking.openURL(urls.web);
      return true;
    } catch {
      return false;
    }
  }
};
