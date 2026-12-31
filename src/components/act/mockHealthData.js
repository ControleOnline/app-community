// Placeholder data until /health_metrics and appointments are wired to the On Act home.
const now = Date.now();
const day = 24 * 60 * 60 * 1000;

export const mockHealthData = Object.freeze({
  weight: {current: 82.4, previous: 83.1, goal: 78, unit: 'kg', measuredAt: new Date(now - 2 * 60 * 60 * 1000).toISOString()},
  bodyFat: 21.5,
  steps: {value: 6840, goal: 10000},
  calories: {value: 1820, goal: 2200, active: 420},
  sleepMinutes: 412,
  restingHeartRate: 62,
  lastWatchSync: new Date(now - 45 * 60 * 1000).toISOString(),
  appointments: [
    {id: 1, title: 'Consulta nutricional', professional: 'Dra. Ana Souza', at: new Date(now + day).toISOString()},
    {id: 2, title: 'Avaliação física', professional: 'Academia Parceira', at: new Date(now + 3 * day).toISOString()},
  ],
});
