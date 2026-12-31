import AsyncStorage from '@react-native-async-storage/async-storage';
import {healthConnect} from './native';

const KEY = 'act-health-hourly';

export const readHourly = async () => (await AsyncStorage.getItem(KEY)) === '1';

/** Turning it on asks for the background permission; without it nothing is scheduled. */
export const setHourly = async wanted => {
  let allowed = wanted;
  if (wanted) {
    const status = await healthConnect.status();
    allowed = status.backgroundGranted || (await healthConnect.requestPermissions(true)).backgroundGranted;
  }
  await healthConnect.setHourlySync(allowed);
  await AsyncStorage.setItem(KEY, allowed ? '1' : '0');
  return Boolean(allowed);
};
