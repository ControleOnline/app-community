import {ACT_I18N, tAct} from './i18n';
import {formatNumber, formatSleep, progressOf} from './actFormat';

const valueOf = item => (typeof item === 'number' ? item : item?.value);
const known = value => Number.isFinite(value);

const withGoal = (value, goal) =>
  goal
    ? {detail: `${tAct(ACT_I18N.of)} ${formatNumber(goal)}`, progress: progressOf(value, goal)}
    : {detail: tAct(ACT_I18N.noGoal)};

const compositionCard = composition => {
  const part = (item, unit, label) => (known(valueOf(item)) ? `${formatNumber(valueOf(item), 1)}${unit} ${tAct(label)}` : null);
  const parts = [
    part(composition?.body_fat, '%', ACT_I18N.bodyFat),
    part(composition?.muscle_mass, ' kg', ACT_I18N.muscle),
    part(composition?.body_water_mass, ' kg', ACT_I18N.water),
    part(composition?.bone_mass, ' kg', ACT_I18N.bone),
  ].filter(Boolean);
  const bmi = valueOf(composition?.bmi);
  if (known(bmi)) parts.push(`${tAct(ACT_I18N.bmi)} ${formatNumber(bmi, 1)}`);
  if (!parts.length) return {empty: ACT_I18N.noDataComposition};
  return {value: parts[0], detail: parts.slice(1).join(' · ')};
};

/** Cards of the home from the real summary. Without a value the card says how to get one. `chart` is the measure it opens. */
export const homeCards = summary => {
  const today = summary?.today || {};
  const steps = valueOf(today.steps);
  const calories = valueOf(today.totalCalories) ?? valueOf(today.activeCalories);
  const onlyActive = !known(valueOf(today.totalCalories));
  const sleep = summary?.sleep?.minutes;
  const resting = valueOf(summary?.restingHeartRate);
  const heart = resting ?? valueOf(summary?.heartRate);
  const watch = {empty: ACT_I18N.noDataWatch};
  const active = valueOf(today.activeCalories);

  return [
    {
      id: 'steps', chart: 'steps', icon: 'shoe-print', label: ACT_I18N.steps,
      ...(known(steps) ? {value: formatNumber(steps), ...withGoal(steps, summary?.goals?.steps)} : watch),
    },
    {
      id: 'calories', chart: known(calories) && onlyActive ? 'active_calories' : 'total_calories', icon: 'fire', label: ACT_I18N.calories,
      ...(!known(calories) ? watch
        : onlyActive ? {value: formatNumber(calories), detail: tAct(ACT_I18N.activeCalories)}
        : {
            value: formatNumber(calories),
            ...withGoal(calories, summary?.goals?.calories),
            ...(known(active) ? {extra: `${formatNumber(active)} ${tAct(ACT_I18N.activeCalories)}`} : {}),
          }),
    },
    {
      id: 'sleep', chart: 'sleep_duration', icon: 'sleep', label: ACT_I18N.sleep, feature: 'sleepInsights',
      ...(known(sleep) ? {value: formatSleep(sleep), detail: tAct(ACT_I18N.lastNight)} : watch),
    },
    {
      id: 'heart', chart: known(resting) ? 'resting_heart_rate' : 'heart_rate', icon: 'heart-pulse', label: known(resting) || !known(heart) ? ACT_I18N.heartRate : ACT_I18N.heartRateNow,
      ...(known(heart) ? {value: `${formatNumber(heart)} ${tAct(ACT_I18N.bpm)}`} : watch),
    },
    {id: 'composition', chart: 'body_fat', icon: 'human', label: ACT_I18N.bodyComposition, feature: 'bodyComposition', ...compositionCard(summary?.composition)},
  ];
};
