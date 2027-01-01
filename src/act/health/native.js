import {NativeEventEmitter, NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {ensureBluetoothPermission} from '@controleonline/ui-common/src/react/services/ThermalPrinterService';

// These modules exist only in the On Act Android build.
const {ActHealth, ActScale, ActWatch} = NativeModules || {};

export const hasHealthConnect = Boolean(ActHealth);
export const hasScales = Boolean(ActScale);
export const hasWatches = Boolean(ActWatch);

const json = async promise => JSON.parse(await promise);

const listenTo = (module, handlers) => {
  const emitter = new NativeEventEmitter(module);
  const subscriptions = Object.entries(handlers).map(([event, handler]) => emitter.addListener(event, handler));
  return () => subscriptions.forEach(subscription => subscription.remove());
};

export const healthConnect = {
  status: () => json(ActHealth.getStatus()),
  requestPermissions: background => json(ActHealth.requestPermissions(Boolean(background))),
  read: since => json(ActHealth.read(since)),
  requestHistory: () => json(ActHealth.requestHistoryPermission()),
  readWeighings: () => json(ActHealth.readWeighings()),
  openSettings: () => ActHealth.openSettings(),
  sources: () => json(ActHealth.getSources()),
  setHourlySync: enabled => ActHealth.setHourlySync(Boolean(enabled)),
};

/** Spreadsheet sent to On Act by the sharing menu of another app; each one is delivered once. */
export const takeSharedFile = async () => (hasHealthConnect ? json(ActHealth.takeSharedFile()) : null);

export const requestBluetooth = async () => {
  // Same request as the printers; the search permission belongs to the group already accepted there.
  if (!(await ensureBluetoothPermission())) return false;
  const {PERMISSIONS, RESULTS} = PermissionsAndroid;
  const search = Number(Platform.Version) >= 31 ? PERMISSIONS.BLUETOOTH_SCAN : PERMISSIONS.ACCESS_FINE_LOCATION;
  return (await PermissionsAndroid.request(search)) === RESULTS.GRANTED;
};

/** Same permission, without asking: for what runs without the person. */
export const hasBluetooth = async () =>
  hasWatches && (Number(Platform.Version) < 31 || PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT));

export const scaleRadio = {
  isEnabled: () => ActScale.isEnabled(),
  startScan: () => ActScale.startScan(),
  stopScan: () => ActScale.stopScan(),
  connect: (address, services) => ActScale.connect(address, services),
  write: ({service, characteristic, hex}) => ActScale.write(service, characteristic, hex),
  disconnect: () => ActScale.disconnect(),
  listen: handlers => listenTo(ActScale, handlers),
};

/** Several watches at once: every call names the address it is for. */
export const watchRadio = {
  startScan: () => ActWatch.startScan(),
  stopScan: () => ActWatch.stopScan(),
  known: () => json(ActWatch.known()),
  connect: address => json(ActWatch.connect(address)),
  read: (address, service, characteristic) => ActWatch.read(address, service, characteristic),
  subscribe: (address, service, characteristic) => ActWatch.subscribe(address, service, characteristic),
  write: (address, service, characteristic, hex) => ActWatch.write(address, service, characteristic, hex),
  requestMtu: (address, size) => ActWatch.requestMtu(address, size),
  disconnect: address => ActWatch.disconnect(address),
  listen: handlers => listenTo(ActWatch, handlers),
};
