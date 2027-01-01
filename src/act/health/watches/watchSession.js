import {decodeRead, listenable, readable} from './gattReads';
import {createReport} from './report';
import {
  assertAllowed, batteryFrame, decodeBattery, decodeVersion, isAnswerTo, isUte, timeFrame, UTE, versionFrame,
} from './ute';

const ANSWER_MS = 3000;
const LISTEN_MS = 8000;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Why a connection failed, in the words the screen knows. */
export const failureOf = error => {
  const code = String(error?.code || '');
  if (code === 'bluetooth_off' || code === 'permission') return code;
  return 'unreachable';
};

/**
 * Visits one watch: connects, sets its clock and reads version and battery. A watch of an unknown
 * family is only read and listened to. Never throws: the result says what happened.
 */
export const visitWatch = async ({radio, address, now = () => new Date(), listenMs = LISTEN_MS, answerMs = ANSWER_MS}) => {
  const report = createReport(address);
  const result = {state: 'connected', recognized: false, at: now().getTime()};
  const waiting = [];
  const stopListening = radio.listen({
    ActWatchData: data => {
      if (data.address !== address) return;
      report.frame('in', data.characteristic, data.hex);
      const index = waiting.findIndex(({frame}) => data.characteristic === UTE.notify && isAnswerTo(frame, data.hex));
      if (index >= 0) waiting.splice(index, 1)[0].resolve(data.hex);
    },
  });

  // One command at a time: this family ignores a command sent before the previous answer.
  const ask = async frame => {
    const pending = {frame: assertAllowed(frame)};
    const answer = new Promise(resolve => {
      pending.resolve = resolve;
      pending.timer = setTimeout(() => resolve(null), answerMs);
    });
    waiting.push(pending);
    try {
      report.frame('out', UTE.write, frame);
      await radio.write(address, UTE.service, UTE.write, frame);
      return await answer;
    } catch (error) {
      report.note(`write ${frame.slice(0, 2)}: ${error?.message}`);
      return null;
    } finally {
      clearTimeout(pending.timer);
      const index = waiting.indexOf(pending);
      if (index >= 0) waiting.splice(index, 1);
    }
  };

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
      const clock = now();
      const sent = timeFrame(clock);
      result.time = (await ask(sent)) ? 'set' : 'unconfirmed';
      result.timeAt = clock.getTime();
      const version = decodeVersion((await ask(versionFrame())) || '');
      if (version) result.version = version;
      const battery = decodeBattery((await ask(batteryFrame())) || '');
      if (battery) Object.assign(result, {battery: battery.level, charging: battery.charging});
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
