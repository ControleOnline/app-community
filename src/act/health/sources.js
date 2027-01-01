// Who wrote into Health Connect: one entry per app and device.
const APPS = {
  'com.google.android.apps.fitness': 'Google Fit',
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.xiaomi.wearable': 'Mi Fitness',
  'com.mi.health': 'Mi Fitness',
  'com.huami.watch.hmwatchmanager': 'Zepp',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
};
// Health Connect device types.
const KINDS = {1: 'watch', 2: 'phone', 3: 'scale', 4: 'ring', 6: 'band'};
const ORDER = {watch: 0, band: 1, ring: 2, other: 3, scale: 4, phone: 5};

const deviceName = ({manufacturer, model}) => {
  if (!model) return manufacturer || '';
  return manufacturer && !model.toLowerCase().startsWith(manufacturer.toLowerCase()) ? `${manufacturer} ${model}` : model;
};

export const toSourceList = sources =>
  (sources || [])
    .map(source => {
      const app = source.app || APPS[source.origin] || source.origin;
      const device = deviceName(source);
      return {
        key: `${source.origin}|${source.manufacturer || ''}|${source.model || ''}`,
        name: device || app,
        app: device ? app : '',
        kind: KINDS[source.type] || 'other',
        lastAt: source.lastAt,
      };
    })
    .sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || b.lastAt - a.lastAt);
