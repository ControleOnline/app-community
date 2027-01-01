import {fromHealthConnect} from '../metrics';
import {SAME_MOMENT_MS} from './plan';

/**
 * Old weights and body fat of Health Connect -> one group per app that wrote them, with the same ids
 * as the normal sync. A body fat joins the weight of the same app and moment.
 */
export const groupHistory = records => {
  const groups = new Map();
  [...(records || [])]
    .sort((a, b) => (a.type === b.type ? a.start - b.start : a.type === 'weight' ? -1 : 1))
    .forEach(record => {
      const [metric] = fromHealthConnect([record]);
      if (!metric) return;
      if (!groups.has(record.origin)) groups.set(record.origin, {origin: record.origin, name: record.app || record.origin, weighings: [], recent: 0});
      const group = groups.get(record.origin);
      if (metric.type !== 'weight') {
        // Both lists are in order of time, so the search goes on from the last match.
        const {weighings} = group;
        while (group.recent < weighings.length && weighings[group.recent].at < record.start - SAME_MOMENT_MS) group.recent++;
        const weighing = weighings[group.recent];
        if (weighing && Math.abs(weighing.at - record.start) < SAME_MOMENT_MS && !weighing.metrics.some(({type}) => type === metric.type)) {
          weighing.metrics.push(metric);
          return;
        }
        group.loose = [...(group.loose || []), {at: record.start, metrics: [metric]}];
        return;
      }
      group.weighings.push({at: record.start, metrics: [metric]});
    });
  return [...groups.values()].map(({origin, name, weighings, loose = []}) => ({origin, name, weighings: [...weighings, ...loose]}));
};
