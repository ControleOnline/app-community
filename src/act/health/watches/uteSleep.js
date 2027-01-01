import {toIsoLocal} from '../time';
import {idOf, isPlausible, sleepPhases} from './uteHistory';

// The watch takes stillness for sleep: a few minutes looking at the phone become a "night". Less than
// this, already with the pieces of the night together, is shown but not stored.
export const MIN_ASLEEP = 30;
const EVENING = 18;
const NOON = 12;
const KEEP_MS = 40 * 24 * 60 * 60 * 1000;

/**
 * The day a sleep belongs to is decided by its start: from 18:00 on it is already the next day's
 * night. So a night read before midnight and again in the morning is the same one.
 */
const dayOf = start => {
  const date = new Date(start);
  if (date.getHours() >= EVENING) date.setDate(date.getDate() + 1);
  return toIsoLocal(date).slice(0, 10);
};

const isNight = start => {
  const hour = new Date(start).getHours();
  return hour >= EVENING || hour < NOON;
};
const overlaps = (a, b) => a.start < b.end && b.start < a.end;

/**
 * Number 1 is the first sleep of the night; any other uses its starting time. `nights` remembers who
 * owns number 1 on each day: when the watch stops delivering a night, a nap never takes its place.
 */
export const sleepMetrics = (sessions, {address, now, nights = {}}) => {
  const owners = Object.fromEntries(Object.entries(nights).filter(([, {end}]) => now - end < KEEP_MS));
  const plausible = sessions.filter(session => isPlausible(session.start, now) && isPlausible(session.end, now));
  const asleep = session => sleepPhases(session).asleep;
  const kept = plausible
    .filter(session => asleep(session) >= MIN_ASLEEP)
    .map(session => {
      const {start, end} = session;
      const day = dayOf(start);
      if (!owners[day] && isNight(start)) owners[day] = {start, end};
      const first = owners[day] && overlaps(owners[day], session);
      if (first) owners[day] = {start: Math.min(start, owners[day].start), end: Math.max(end, owners[day].end)};
      return {
        session,
        metric: {
          type: 'sleep_duration',
          // The API keeps the time asleep; the phases go along for the screen only.
          value: asleep(session),
          measuredAt: toIsoLocal(start),
          endAt: toIsoLocal(end),
          externalId: idOf(address, 'sleep', `${day}:${first ? 1 : toIsoLocal(start).slice(11, 16).replace(':', '')}`),
        },
      };
    });
  return {
    kept,
    short: plausible.map(asleep).filter(minutes => minutes > 0 && minutes < MIN_ASLEEP),
    nights: owners,
  };
};
