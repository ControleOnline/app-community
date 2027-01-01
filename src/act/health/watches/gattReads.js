import {fromHex, isUuid16} from '../scales/bytes';

const READ = 0x02;
const LISTEN = 0x10 | 0x20;

// Device Information and battery. The serial number (2a25) and the system id (2a23) identify the
// person's device and help nothing here, so they are never read.
export const INFO_FIELDS = {
  '2a24': 'model',
  '2a26': 'firmware',
  '2a27': 'hardware',
  '2a28': 'software',
  '2a29': 'manufacturer',
};

const STANDARD = /^0000[0-2][0-9a-f]{3}-0000-1000-8000-00805f9b34fb$/i;
// Firmware update services (Nordic and Realtek): not even read.
const FIRMWARE = /^(0000fe59-|00001530-1212-|0000d0ff-|00006287-)/i;

const each = (services, accept) =>
  services.flatMap(({uuid: service, characteristics}) =>
    characteristics.filter(item => accept(service, item)).map(({uuid}) => ({service, characteristic: uuid})),
  );

const isMakers = service => !STANDARD.test(service) && !FIRMWARE.test(service);

/** What may be read from any watch without changing it. */
export const readable = services =>
  each(services, (service, {uuid, properties}) => {
    if (!(properties & READ)) return false;
    if (isUuid16(service, '180a')) return Object.keys(INFO_FIELDS).some(short => isUuid16(uuid, short));
    if (isUuid16(service, '180f')) return isUuid16(uuid, '2a19');
    return isMakers(service);
  });

export const listenable = services => each(services, (service, {properties}) => isMakers(service) && Boolean(properties & LISTEN));

/** Text fields and the battery of the standard services. */
export const decodeRead = (characteristic, hex) => {
  const bytes = fromHex(hex);
  if (isUuid16(characteristic, '2a19')) return bytes[0] <= 100 ? {battery: bytes[0]} : null;
  const field = Object.entries(INFO_FIELDS).find(([short]) => isUuid16(characteristic, short))?.[1];
  const text = String.fromCharCode(...bytes.filter(code => code > 31 && code < 127)).trim();
  return field && text ? {[field]: text} : null;
};
