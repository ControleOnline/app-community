const LIMITS = {weight: [20, 300], steps: [100, 100000], calories: [500, 10000]};

export const goalsToForm = goals =>
  Object.fromEntries(Object.keys(LIMITS).map(name => [name, goals?.[name] ? String(goals[name]).replace('.', ',') : '']));

/** Blank clears the goal (null). Returns null when any number is not usable. */
export const parseGoals = form => {
  const goals = {};
  for (const [name, [min, max]] of Object.entries(LIMITS)) {
    const text = String(form[name] || '').trim();
    if (!text) {
      goals[name] = null;
      continue;
    }
    // "10.000" steps is ten thousand; a weight such as "72.5" keeps its decimal point.
    const value = Number(name === 'weight' ? text.replace(',', '.') : text.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(value) || value < min || value > max) return null;
    goals[name] = name === 'weight' ? value : Math.round(value);
  }
  return goals;
};
