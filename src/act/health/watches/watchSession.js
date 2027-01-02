import {decodeRead, listenable, readable} from './gattReads';
import {createReport} from './report';
import {isUte, UTE} from './ute';
import {createChannel} from './uteChannel';
import {syncUte} from './uteSync';

const LISTEN_MS = 8000;
const MTU = 247; // sleep arrives in frames longer than the default 20 bytes

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Why a connection failed, in the words the screen knows. */
export const failureOf = error => {
  const code = String(error?.code || '');
  if (code === 'bluetooth_off' || code === 'permission') return code;
  return 'unreachable';
};

/**
 * Visits one watch: connects, sets its clock, writes the settings and reads what it kept. A watch of
 * an unknown family is only read and listened to. Never throws: the result says what happened.
 */
export const visitWatch = async ({
  radio, address, now = () => new Date(), stepsGoal, applied, nights, keep = async () => {}, listenMs = LISTEN_MS, answerMs, idleMs,
}) => {
  const report = createReport(address);
  const result = {state: 'connected', recognized: false, at: now().getTime()};
  const channel = createChannel({radio, address, report, answerMs, idleMs});
  const stopListening = radio.listen({
    ActWatchData: data => {
      if (data.address !== address) return;
      report.frame('in', data.characteristic, data.hex);
      channel.receive(data.characteristic, data.hex);
    },
  });

  const listen = async ({service, characteristic}) => {
    try {
      await radio.subscribe(address, service, characteristic);
    } catch (error) {
      report.note(`subscribe ${characteristic}: ${error?.message}`);
    }
  };

  try {
    const services = await radio.connect(address);
    report.services(services);
    result.recognized = isUte(services);

    if (result.recognized) {
      await listen({service: UTE.service, characteristic: UTE.notify});
      await listen({service: UTE.dataService, characteristic: UTE.dataNotify});
      const beforeHistory = () => radio.requestMtu(address, MTU).catch(error => report.note(`mtu: ${error?.message}`));
      Object.assign(result, await syncUte({channel, address, now, stepsGoal, applied, nights, beforeHistory, keep}));
    }

    for (const {service, characteristic} of readable(services)) {
      try {
        const hex = await radio.read(address, service, characteristic);
        report.frame('read', characteristic, hex);
        const {battery, ...info} = decodeRead(characteristic, hex) || {};
        if (battery !== undefined) result.battery = result.battery ?? battery;
        result.info = {...result.info, ...info};
      } catch (error) {
        report.note(`read ${characteristic}: ${error?.message}`);
      }
    }

    if (!result.recognized) {
      for (const target of listenable(services)) await listen(target);
      await wait(listenMs);
    }
  } catch (error) {
    report.note(`connect: ${error?.code || error?.message}`);
    Object.assign(result, {state: 'failed', reason: failureOf(error)});
  } finally {
    stopListening();
    await Promise.resolve(radio.disconnect(address)).catch(() => {});
  }
  return {...result, report: report.build(result, now())};
};
