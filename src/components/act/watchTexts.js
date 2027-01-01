import {ACT_I18N, tAct} from './i18n';
import {formatDateTime, formatNumber, formatSleep} from './actFormat';

const pad = value => String(value).padStart(2, '0');
const clock = at => `${pad(new Date(at).getHours())}:${pad(new Date(at).getMinutes())}`;

const FAILURES = {
  bluetooth_off: ACT_I18N.scaleBluetoothOff,
  permission: ACT_I18N.watchNoPermission,
  unreachable: ACT_I18N.watchUnreachable,
};

/** What happened in the last visit to one watch, in one sentence or two. */
export const visitText = last => {
  if (!last) return tAct(ACT_I18N.watchNotRead);
  if (last.state !== 'connected') return tAct(FAILURES[last.reason] || ACT_I18N.watchUnreachable);
  if (last.time === 'set') return `${tAct(ACT_I18N.watchConnected)} ${tAct(ACT_I18N.watchTimeSet)} ${clock(last.timeAt)}.`;
  return `${tAct(ACT_I18N.watchConnected)} ${tAct(last.time === 'unconfirmed' ? ACT_I18N.watchTimeUnconfirmed : ACT_I18N.watchUnknownModel)}`;
};

const SETTINGS = {units: ACT_I18N.watchSetUnits, goal: ACT_I18N.watchSetGoal, heartRate: ACT_I18N.watchSetHeartRate, oxygen: ACT_I18N.watchSetOxygen};
const HISTORIES = {steps: ACT_I18N.steps, heartRate: ACT_I18N.heartRateNow, oxygen: ACT_I18N.oxygen, sleep: ACT_I18N.sleep};

const settingName = ([key, {value}]) => `${tAct(SETTINGS[key])}${value ? ` (${formatNumber(value)})` : ''}`;
const sentence = (label, names) => (names.length ? `${tAct(label)}: ${names.join(', ')}.` : '');
const shortDate = iso => formatDateTime(iso);

/** What was written to the watch; what it did not confirm is listed apart. */
export const settingTexts = ({settings, last}) => {
  if (!settings) return [];
  const entries = Object.entries(settings);
  const time = last?.time === 'set' ? [tAct(ACT_I18N.watchSetTime)] : [];
  return [
    sentence(ACT_I18N.watchWritten, [...time, ...entries.filter(([, {ok}]) => ok).map(settingName)]),
    sentence(ACT_I18N.watchNotConfirmed, entries.filter(([, {ok}]) => !ok).map(settingName)),
  ].filter(Boolean);
};

const plainDate = iso => iso.slice(0, 10).split('-').reverse().join('/');

/** Readings stamped before the clock was set: they exist on the watch and are not stored. */
const wrongDateText = ({wrongDate, wrongFrom, wrongTo}) => {
  const from = wrongFrom ? plainDate(wrongFrom) : '';
  const to = wrongTo ? plainDate(wrongTo) : '';
  const dates = from ? ` (${tAct(ACT_I18N.dateFrom)} ${from}${to === from ? '' : ` ${tAct(ACT_I18N.until)} ${to}`})` : '';
  return wrongDate === 1
    ? `1 ${tAct(ACT_I18N.wrongDateOne)}${dates} ${tAct(ACT_I18N.notStoredOne)}.`
    : `${formatNumber(wrongDate)} ${tAct(ACT_I18N.wrongDateMany)}${dates} ${tAct(ACT_I18N.notStoredMany)}.`;
};

/** What was read, how much and of when; then what came empty and what the model does not offer. */
export const historyTexts = ({history, recognized}) => {
  if (!history) return [];
  const entries = Object.entries(history).filter(([key]) => HISTORIES[key]);
  const names = (...states) => entries.filter(([, {state}]) => states.includes(state)).map(([key]) => tAct(HISTORIES[key]));
  const read = entries
    .filter(([, {count}]) => count > 0)
    .map(([key, {count, from, to}]) => `${tAct(HISTORIES[key])}: ${count} ${tAct(count === 1 ? ACT_I18N.reading : ACT_I18N.readings)}, ${shortDate(from)} ${tAct(ACT_I18N.until)} ${shortDate(to)}`);
  const phases = history.sleep?.phases;
  const wrong = entries.filter(([, {wrongDate}]) => wrongDate > 0).map(([key, item]) => `${tAct(HISTORIES[key])}: ${wrongDateText(item)}`);
  // A visit saved by 1.10.360 has no packet count: nothing can be said about why it came empty.
  const unread = entries.filter(([, {state, packets, count, wrongDate, short}]) => state === 'read' && packets !== undefined && !count && !wrongDate && !short);
  const nameOf = ([key]) => tAct(HISTORIES[key]);
  return [
    ...read,
    phases
      ? `${tAct(ACT_I18N.lastSleep)}: ${formatSleep(phases.asleep)} (${[[ACT_I18N.sleepDeep, phases.deep], [ACT_I18N.sleepLight, phases.light], [ACT_I18N.sleepRem, phases.rem]]
          .filter(([, minutes]) => minutes > 0)
          .map(([label, minutes]) => `${tAct(label)} ${formatSleep(minutes)}`)
          .join(', ')})`
      : '',
    history.sleep?.short ? `${tAct(ACT_I18N.sleep)}: ${history.sleep.short.map(minutes => `${minutes} ${tAct(ACT_I18N.minutesShort)}`).join(', ')}. ${tAct(ACT_I18N.sleepTooShort)}` : '',
    ...wrong,
    sentence(ACT_I18N.watchNothingKept, unread.filter(([, {packets}]) => !packets).map(nameOf)),
    sentence(ACT_I18N.watchNoMeasures, unread.filter(([, {packets}]) => packets).map(nameOf)),
    sentence(ACT_I18N.watchCut, names('partial', 'not_stored')),
    sentence(ACT_I18N.watchNoAnswer, names('silent')),
    recognized ? tAct(ACT_I18N.watchNotOffered) : '',
  ].filter(Boolean);
};

/** The home's line about the watches. "Read" only when one really answered. */
export const homeWatchText = ({phase, result}) => {
  if (phase === 'reading') return tAct(ACT_I18N.watchesReading);
  if (phase === 'permission') return tAct(ACT_I18N.watchNoPermission);
  if (phase === 'failed') return tAct(ACT_I18N.watchesFailed);
  if (!result) return '';
  if (!result.registered) return tAct(ACT_I18N.noWatches);
  if (!result.found) return tAct(ACT_I18N.watchesNone);
  const waiting = result.waiting ? ` ${tAct(ACT_I18N.watchesWaiting)}` : '';
  return `${tAct(ACT_I18N.watchesRead)}: ${result.found} ${tAct(ACT_I18N.of)} ${result.registered}.${waiting}`;
};

export const watchDetails = ({battery, charging, version, contactAt}) =>
  [
    battery === undefined ? '' : `${tAct(ACT_I18N.battery)}: ${battery}%${charging ? ` (${tAct(ACT_I18N.charging)})` : ''}`,
    version ? `${tAct(ACT_I18N.version)}: ${version}` : '',
    contactAt ? `${tAct(ACT_I18N.lastContact)}: ${formatDateTime(contactAt)}` : '',
  ].filter(Boolean);
