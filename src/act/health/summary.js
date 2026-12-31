import AsyncStorage from '@react-native-async-storage/async-storage';
import {toIsoLocal} from './time';

const cacheKey = personId => `act-health-summary:${personId}`;

export const loadCachedSummary = async personId => {
  try {
    const cached = JSON.parse((await AsyncStorage.getItem(cacheKey(personId))) || 'null');
    if (!cached) return null;
    // Yesterday's steps are not today's.
    return cached.date === toIsoLocal(Date.now()).slice(0, 10) ? cached : {...cached, today: null, sleep: null};
  } catch {
    return null;
  }
};

export const cacheSummary = (personId, summary) =>
  AsyncStorage.setItem(cacheKey(personId), JSON.stringify(summary)).catch(() => {});

/** A weighing still waiting for a connection already shows on the home, marked as not sent. */
export const withPendingWeight = (summary, pending) => {
  const latest = pending
    .filter(({metric}) => metric.type === 'weight')
    .sort((a, b) => new Date(b.metric.measuredAt) - new Date(a.metric.measuredAt))[0];
  if (!latest) return summary;
  const saved = summary?.weight;
  if (saved && new Date(saved.measuredAt) >= new Date(latest.metric.measuredAt)) return summary;
  return {
    ...summary,
    weight: {
      value: latest.metric.value,
      unit: 'kg',
      measuredAt: latest.metric.measuredAt,
      device: latest.device,
      change: saved ? Number((latest.metric.value - saved.value).toFixed(2)) : null,
      waiting: true,
    },
  };
};
