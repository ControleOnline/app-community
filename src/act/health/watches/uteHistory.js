import {fromHex, u16be} from '../scales/bytes';
import {toIsoLocal} from '../time';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const STEP_MS = 10 * MINUTE;
const OLDEST_MS = 30 * DAY;
const AHEAD_MS = 5 * MINUTE;
const NAP_GAP_MS = HOUR;
const STAGES = {1: 'deep', 2: 'light', 3: 'awake', 4: 'rem'};

/** A date of the watch in local time; null when the calendar has no such day or hour. */
const localDate = (year, month, day, hour = 0, minute = 0) => {
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day || hour > 24 || minute > 59) return null;
  return new Date(year, month - 1, day, hour, minute).getTime();
};

/**
 * A watch with the wrong clock stamps its readings with the wrong date. What is in the future or
 * older than any watch keeps (30 days) was recorded before the clock was set and is discarded.
 */
export const isPlausible = (at, now) => Number.isFinite(at) && at <= now + AHEAD_MS && at >= now - OLDEST_MS;

/**
 * b2 yyyy mm dd hh + steps of that hour; the running and walking details are not used. An hour 24
 * closes the day it names, so it never moves to the next date.
 */
export const decodeSteps = hex => {
  const bytes = fromHex(hex);
  if (bytes[0] !== 0xb2 || bytes.length !== 18) return null;
  const closing = bytes[5] === 24;
  const at = localDate(u16be(bytes, 1), bytes[3], bytes[4], closing ? 23 : bytes[5]);
  return [{at, value: u16be(bytes, 6) || null, closing}];
};

// Twelve values, ten minutes apart, the last one at the time of the frame. ff, 00 and what no body
// gives mean "not measured": the value is null, and it is only counted.
const series = (values, last, min, max) =>
  values.map((value, index) => ({
    at: last === null ? null : last - (values.length - 1 - index) * STEP_MS,
    value: value >= min && value <= max ? value : null,
  }));

/**
 * What a history brought: accepted readings, empty ones and those stamped with an impossible date,
 * which are never stored nor corrected, only counted with the dates they claim.
 */
export const sortReadings = (readings, now) => {
  const measured = readings.filter(({value}) => value !== null);
  const wrong = measured.filter(({at}) => !isPlausible(at, now));
  const dates = wrong.map(({at}) => at).filter(Number.isFinite).sort((a, b) => a - b);
  return {
    accepted: measured.filter(({at}) => isPlausible(at, now)),
    counts: {
      values: measured.length,
      empty: readings.length - measured.length,
      wrongDate: wrong.length,
      ...(dates.length ? {wrongFrom: toIsoLocal(dates[0]), wrongTo: toIsoLocal(dates[dates.length - 1])} : {}),
    },
  };
};

/** f7 yyyy mm dd hh + 12 values in beats per minute. */
export const decodeHeartRate = hex => {
  const bytes = fromHex(hex);
  if (bytes[0] !== 0xf7 || bytes.length !== 18) return null;
  return series(bytes.slice(6), localDate(u16be(bytes, 1), bytes[3], bytes[4], bytes[5]), 25, 250);
};

/** 34 fa yyyy mm dd hh min + 12 values in percent. */
export const decodeOxygen = hex => {
  const bytes = fromHex(hex);
  if (bytes[0] !== 0x34 || bytes[1] !== 0xfa || bytes.length !== 20) return null;
  return series(bytes.slice(8), localDate(u16be(bytes, 2), bytes[4], bytes[5], bytes[6], bytes[7]), 50, 100);
};

/**
 * 31 01 yyyy mm dd count opens a night, named by the day it ended; then 32 + records of six bytes
 * (hour, minute, stage, unknown, minutes). An evening hour before midnight belongs to the day before.
 */
export const createSleepReader = () => {
  const segments = [];
  let day = null;
  let afterMidnight = false;
  let empty = 0;
  let impossible = 0;
  return {
    /** True when the frame belongs to the sleep history. */
    take(hex) {
      const bytes = fromHex(hex);
      if (bytes[0] === 0x31 && bytes[1] === 1 && bytes.length >= 6) {
        day = [u16be(bytes, 2), bytes[4], bytes[5]];
        afterMidnight = false;
        return true;
      }
      if (bytes[0] !== 0x32 || !day || (bytes.length - 1) % 6) return false;
      for (let at = 1; at < bytes.length; at += 6) {
        const [hour, minute, stage] = bytes.slice(at, at + 3);
        if (hour <= 12) afterMidnight = true;
        const midnight = localDate(...day);
        const date = midnight === null ? null : new Date(midnight);
        if (date && !afterMidnight) date.setDate(date.getDate() - 1);
        const start = date ? localDate(date.getFullYear(), date.getMonth() + 1, date.getDate(), hour, minute) : null;
        const minutes = u16be(bytes, at + 4);
        if (!STAGES[stage] || minutes < 1 || minutes > 1440) empty++;
        else if (start === null) impossible++;
        else segments.push({start, end: start + minutes * MINUTE, stage: STAGES[stage]});
      }
      return true;
    },
    /** Every stage as a reading, to be counted like the other histories. */
    readings: () => [
      ...segments.map(({start, stage}) => ({at: start, value: stage})),
      ...Array.from({length: impossible}, () => ({at: null, value: 'unknown'})),
      ...Array.from({length: empty}, () => ({at: null, value: null})),
    ],
    /** One session per night or nap. Repeated segments count once. */
    sessions() {
      const unique = [...new Map(segments.map(segment => [segment.start, segment])).values()].sort((a, b) => a.start - b.start);
      return unique.reduce((list, segment) => {
        const last = list[list.length - 1];
        if (last && segment.start - last.end <= NAP_GAP_MS) {
          last.stages.push(segment);
          last.end = Math.max(last.end, segment.end);
        } else {
          list.push({start: segment.start, end: segment.end, stages: [segment]});
        }
        return list;
      }, []);
    },
  };
};

export const sleepPhases = ({stages}) => {
  const minutes = {deep: 0, light: 0, rem: 0, awake: 0};
  stages.forEach(({start, end, stage}) => {
    minutes[stage] += Math.round((end - start) / MINUTE);
  });
  return {...minutes, asleep: minutes.deep + minutes.light + minutes.rem};
};

// The address keeps two equal watches apart; the time of the reading makes it the same every time.
const idOf = (address, type, suffix) => `ble:${String(address).replace(/[^0-9a-f]/gi, '').toUpperCase()}:${type}:${suffix}`;
const unique = metrics => [...new Map(metrics.map(metric => [metric.externalId, metric])).values()];

/** Steps of each hour; the current hour grows, and reading it again updates it. */
export const stepMetrics = (readings, {address, now}) =>
  unique(
    readings
      .filter(({at, value}) => value !== null && isPlausible(at, now))
      .map(({at, value, closing}) => ({
        type: 'steps',
        value,
        measuredAt: toIsoLocal(at),
        endAt: toIsoLocal(Math.max(at + MINUTE, Math.min(at + HOUR, now))),
        externalId: idOf(address, 'steps', closing ? `${toIsoLocal(at).slice(0, 10)}T24` : toIsoLocal(at).slice(0, 13)),
      })),
  );

export const pointMetrics = (type, readings, {address, now}) =>
  unique(
    readings
      .filter(({at, value}) => value !== null && isPlausible(at, now))
      .map(({at, value}) => ({type, value, measuredAt: toIsoLocal(at), externalId: idOf(address, type, Math.floor(at / 1000))})),
  );

/** The API keeps the time asleep; the phases go along for the screen only. */
export const sleepMetrics = (sessions, {address, now}) => {
  const perDay = {};
  return sessions
    .filter(session => isPlausible(session.start, now) && isPlausible(session.end, now) && sleepPhases(session).asleep > 0)
    .map(session => {
      const day = toIsoLocal(session.end).slice(0, 10);
      perDay[day] = (perDay[day] || 0) + 1;
      return {
        session,
        metric: {
          type: 'sleep_duration',
          value: sleepPhases(session).asleep,
          measuredAt: toIsoLocal(session.start),
          endAt: toIsoLocal(session.end),
          externalId: idOf(address, 'sleep', `${day}:${perDay[day]}`),
        },
      };
    });
};
