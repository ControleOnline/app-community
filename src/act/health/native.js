import {NativeEventEmitter, NativeModules, PermissionsAndroid, Platform} from 'react-native';

// Both modules exist only in the On Act Android build.
const {ActHealth, ActScale} = NativeModules || {};

export const hasHealthConnect = Boolean(ActHealth);
export const hasScales = Boolean(ActScale);

const json = async promise => JSON.parse(await promise);

export const healthConnect = {
  status: () => json(ActHealth.getStatus()),
  requestPermissions: background => json(ActHealth.requestPermissions(Boolean(background))),
  read: since => json(ActHealth.read(since)),
  openSettings: () => ActHealth.openSettings(),
  setHourlySync: enabled => ActHealth.setHourlySync(Boolean(enabled)),
};

export const requestBluetooth = async () => {
  const {PERMISSIONS, RESULTS} = PermissionsAndroid;
  const wanted = Platform.Version >= 31
    ? [PERMISSIONS.BLUETOOTH_SCAN, PERMISSIONS.BLUETOOTH_CONNECT]
    : [PERMISSIONS.ACCESS_FINE_LOCATION];
  const answers = await PermissionsAndroid.requestMultiple(wanted);
  return wanted.every(name => answers[name] === RESULTS.GRANTED);
};

export const scaleRadio = {
  isEnabled: () => ActScale.isEnabled(),
  startScan: () => ActScale.startScan(),
  stopScan: () => ActScale.stopScan(),
  connect: (address, services) => ActScale.connect(address, services),
  write: ({service, characteristic, hex}) => ActScale.write(service, characteristic, hex),
  disconnect: () => ActScale.disconnect(),
  listen(handlers) {
    const emitter = new NativeEventEmitter(ActScale);
    const subscriptions = Object.entries(handlers).map(([event, handler]) => emitter.addListener(event, handler));
    return () => subscriptions.forEach(subscription => subscription.remove());
  },
};
