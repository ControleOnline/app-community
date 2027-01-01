import AsyncStorage from '@react-native-async-storage/async-storage';
import {currentPersonId} from './healthApi';
import {healthConnect} from './native';
import {listWatches} from './watches/registry';

const KEY = 'act-health-hourly';

export const readHourly = async () => (await AsyncStorage.getItem(KEY)) === '1';

/** One hourly task serves Health Connect and the watches: it runs while either needs it. */
export const scheduleHourly = async () =>
  healthConnect.setHourlySync((await readHourly()) || (await listWatches(currentPersonId())).length > 0);

/** Turning it on asks for the background permission; without it nothing is scheduled. */
export const setHourly = async wanted => {
  let allowed = wanted;
  if (wanted) {
    const status = await healthConnect.status();
    allowed = status.backgroundGranted || (await healthConnect.requestPermissions(true)).backgroundGranted;
  }
  await AsyncStorage.setItem(KEY, allowed ? '1' : '0');
  await scheduleHourly();
  return Boolean(allowed);
};
