import {NativeEventEmitter, NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {ensureBluetoothPermission} from '@controleonline/ui-common/src/react/services/ThermalPrinterService';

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
  sources: () => json(ActHealth.getSources()),
  setHourlySync: enabled => ActHealth.setHourlySync(Boolean(enabled)),
};

export const requestBluetooth = async () => {
  // Same request as the printers; the search permission belongs to the group already accepted there.
  if (!(await ensureBluetoothPermission())) return false;
  const {PERMISSIONS, RESULTS} = PermissionsAndroid;
  const search = Number(Platform.Version) >= 31 ? PERMISSIONS.BLUETOOTH_SCAN : PERMISSIONS.ACCESS_FINE_LOCATION;
  return (await PermissionsAndroid.request(search)) === RESULTS.GRANTED;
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
