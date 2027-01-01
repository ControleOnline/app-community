import {
  autoHeartRateFrame, autoOxygenFrame, batteryFrame, decodeBattery, decodeVersion, HISTORY, stepsGoalFrame, timeFrame, unitsFrame, versionFrame,
} from './ute';
import {createSleepReader, decodeHeartRate, decodeOxygen, decodeSteps, pointMetrics, sleepPhases, sortReadings, stepMetrics} from './uteHistory';
import {sleepMetrics} from './uteSleep';

/** What is written besides the clock. Without the person's goal that command does not exist. */
export const settingsPlan = ({stepsGoal} = {}) =>
  [
    {key: 'units', frame: unitsFrame()},
    {key: 'goal', frame: stepsGoalFrame(stepsGoal), value: stepsGoal},
    {key: 'heartRate', frame: autoHeartRateFrame()},
    {key: 'oxygen', frame: autoOxygenFrame()},
  ].filter(({frame}) => frame);

const ends = prefix => hex => String(hex).toLowerCase().startsWith(prefix);

const readList = async (channel, frame, decode, end) => {
  const readings = [];
  const outcome = await channel.stream(frame, {
    take: hex => {
      const values = decode(hex);
      if (values) readings.push(...values);
      return Boolean(values);
    },
    isEnd: ends(end),
  });
  return {...outcome, readings};
};

const HISTORIES = [
  {
    key: 'steps',
    read: async (channel, context) => {
      const {readings, ...outcome} = await readList(channel, HISTORY.steps, decodeSteps, 'b2fd');
      return {...outcome, counts: sortReadings(readings, context.now).counts, metrics: stepMetrics(readings, context)};
    },
  },
  {
    key: 'heartRate',
    read: async (channel, context) => {
      const {readings, ...outcome} = await readList(channel, HISTORY.heartRate, decodeHeartRate, 'f7fd');
      return {...outcome, counts: sortReadings(readings, context.now).counts, metrics: pointMetrics('heart_rate', readings, context)};
    },
  },
  {
    key: 'oxygen',
    read: async (channel, context) => {
      const {readings, ...outcome} = await readList(channel, HISTORY.oxygen, decodeOxygen, '34fafd');
      return {...outcome, counts: sortReadings(readings, context.now).counts, metrics: pointMetrics('oxygen_saturation', readings, context)};
    },
  },
  {
    key: 'sleep',
    read: async (channel, context) => {
      const reader = createSleepReader();
      const outcome = await channel.stream(HISTORY.sleep, {take: reader.take, isEnd: ends('3102')});
      const {kept, short, nights} = sleepMetrics(reader.sessions(), context);
      const longest = kept.filter(({session}) => context.now - session.end < 24 * 60 * 60 * 1000).sort((a, b) => b.metric.value - a.metric.value)[0];
      return {
        ...outcome,
        counts: sortReadings(reader.readings(), context.now).counts,
        metrics: kept.map(({metric}) => metric),
        short,
        nights,
        phases: longest ? sleepPhases(longest.session) : null,
      };
    },
  },
];

const summaryOf = ({complete, received, counts, metrics, phases, short}) => ({
  // Nothing at all came, not even the end: the watch does not know this history.
  state: complete ? 'read' : received ? 'partial' : 'silent',
  count: metrics.length,
  packets: received,
  ...counts,
  ...(metrics.length ? {from: metrics.map(({measuredAt}) => measuredAt).sort()[0], to: metrics.map(metric => metric.endAt || metric.measuredAt).sort().pop()} : {}),
  ...(phases ? {phases} : {}),
  ...(short?.length ? {short} : {}),
});

/**
 * Order: clock, identification, settings, histories. A command that fails is noted and the next one
 * goes on. `keep` stores each history before the next is asked: the watch may delete what it delivered.
 */
export const syncUte = async ({channel, address, now, stepsGoal, applied = {}, nights, beforeHistory, keep}) => {
  const clock = now();
  const result = {time: (await channel.ask(timeFrame(clock))) ? 'set' : 'unconfirmed', timeAt: clock.getTime()};
  const version = decodeVersion((await channel.ask(versionFrame())) || '');
  if (version) result.version = version;
  const battery = decodeBattery((await channel.ask(batteryFrame())) || '');
  if (battery) Object.assign(result, {battery: battery.level, charging: battery.charging});

  result.settings = {};
  for (const {key, frame, value} of settingsPlan({stepsGoal})) {
    // Confirmed before with the same value: writing it every hour would only spend battery.
    const done = applied[key]?.ok && applied[key].frame === frame;
    result.settings[key] = {frame, value, ok: done || Boolean(await channel.ask(frame))};
  }

  await beforeHistory?.();
  result.history = {};
  for (const {key, read} of HISTORIES) {
    const outcome = await read(channel, {address, now: now().getTime(), nights});
    let stored = true;
    if (outcome.metrics.length) {
      stored = await keep(outcome).then(() => true, () => false);
    }
    if (outcome.nights && stored) result.nights = outcome.nights;
    result.history[key] = {...summaryOf(outcome), ...(stored ? {} : {state: 'not_stored'})};
  }
  return result;
};
