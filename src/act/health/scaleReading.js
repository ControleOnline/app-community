import {currentPersonId, syncMetrics} from './healthApi';
import {fromScale} from './metrics';
import {enqueue, flush} from './outbox';

export const scaleDevice = ({address, name, protocol}) => ({
  provider: 'ble',
  identifier: address,
  kind: 'scale',
  name: name || protocol.brand || 'Balança',
  brand: protocol.brand,
  handler: protocol.id,
});

/** Stores first, sends after: a weighing is never lost for lack of signal. */
export const saveScaleReading = async (scale, reading, at = Date.now()) => {
  const personId = currentPersonId();
  if (!personId) throw new Error('logged_out');
  await enqueue(personId, scaleDevice(scale), fromScale(reading, {address: scale.address, at}));
  return flush(personId, syncMetrics);
};

/** Text for support. Bluetooth addresses are cut and names dropped: nothing identifies the person. */
export const buildDiagnostic = (adverts, frames = []) => {
  const lines = adverts.slice(0, 40).map(advert =>
    [
      `aparelho …${String(advert.address).slice(-5)} sinal ${advert.rssi}`,
      ...(advert.services || []).map(uuid => `  serviço ${uuid}`),
      ...(advert.manufacturer || []).map(({id, hex}) => `  fabricante 0x${id.toString(16).padStart(4, '0')} ${hex}`),
      ...(advert.serviceData || []).map(({uuid, hex}) => `  dados ${uuid} ${hex}`),
    ].join('\n'),
  );
  return [
    'On Act: diagnóstico de balança',
    ...lines,
    ...(frames.length ? ['mensagens:', ...frames.slice(-60).map(({characteristic, hex}) => `  ${characteristic} ${hex}`)] : []),
  ].join('\n');
};
