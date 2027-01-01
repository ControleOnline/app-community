// What an import will do, decided before anything is saved. Works for any source: a weighing is
// {at, metrics: [{type, value, measuredAt, externalId}]}.
export const SAME_MOMENT_MS = 10 * 60 * 1000;
// A scale may send 80.25 and its app show 80.3 (or 80.2).
const SAME_WEIGHT_KG = 0.11;

const weightOf = ({metrics}) => metrics.find(({type}) => type === 'weight')?.value;
const slot = at => Math.floor(at / SAME_MOMENT_MS);

const momentIndex = () => {
  const slots = new Map();
  return {
    add(at, value) {
      const found = slots.get(slot(at));
      if (found) found.push({at, value});
      else slots.set(slot(at), [{at, value}]);
    },
    near: at =>
      [-1, 0, 1].flatMap(shift => slots.get(slot(at) + shift) || []).filter(item => Math.abs(item.at - at) < SAME_MOMENT_MS),
  };
};

const indexRows = rows => {
  const byType = new Map();
  const ids = new Set();
  rows.forEach(({type, value, measuredAt, externalId}) => {
    if (!byType.has(type)) byType.set(type, momentIndex());
    byType.get(type).add(new Date(measuredAt).getTime(), Number(value));
    if (externalId) ids.add(`${type}|${externalId}`);
  });
  return {has: ({type, externalId}) => ids.has(`${type}|${externalId}`), near: (type, at) => byType.get(type)?.near(at) || []};
};

const sameWeight = (a, b) => Math.abs(a - b) <= SAME_WEIGHT_KG;

/** Weighings of the list that the account may already have, by weight and moment. */
export const alreadyWeighed = (weighings, weightRows) => {
  const account = indexRows(weightRows);
  return weighings.filter(item => account.near('weight', item.at).some(({value}) => sameWeight(value, weightOf(item))));
};

/**
 * `rows` are the measurements of the account (and the ones still waiting on the phone).
 * - fresh: weighings that enter;
 * - completed: weighings the account has without some measure, such as body fat, that enters now;
 * - known: nothing to add; repeated: the same line again in the file.
 */
export const buildPlan = (weighings, rows) => {
  const account = indexRows(rows);
  const taken = momentIndex();
  const plan = {fresh: [], completed: [], known: 0, repeated: 0};

  [...weighings]
    .sort((a, b) => a.at - b.at)
    .forEach(item => {
      const weight = weightOf(item);
      if (taken.near(item.at).some(({value}) => value === weight)) {
        plan.repeated++;
        return;
      }
      taken.add(item.at, weight);
      const weighed = weight === undefined || account.near('weight', item.at).some(({value}) => sameWeight(value, weight));
      if (!weighed && !item.metrics.some(account.has)) {
        plan.fresh.push(item);
        return;
      }
      const metrics = item.metrics.filter(metric => !account.has(metric) && !account.near(metric.type, item.at).length);
      if (metrics.length) plan.completed.push({...item, metrics});
      else plan.known++;
    });

  const entering = [...plan.fresh, ...plan.completed].sort((a, b) => a.at - b.at);
  const byYear = new Map();
  entering.forEach(({at}) => byYear.set(new Date(at).getFullYear(), (byYear.get(new Date(at).getFullYear()) || 0) + 1));
  return {
    ...plan,
    entering,
    from: entering[0]?.at ?? null,
    to: entering[entering.length - 1]?.at ?? null,
    byYear: [...byYear].sort(([a], [b]) => b - a),
  };
};
