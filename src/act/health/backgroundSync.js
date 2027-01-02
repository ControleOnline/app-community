import {AppRegistry, Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {app_type} from '@appType';
import {healthConnect, hasHealthConnect} from './native';
import {sendPending, syncWatch} from './watchSync';
import {syncWatchesIfDue} from './watches/syncWatches';

const TASK = 'ActHealthSync';

// Without a screen the stored session is still loading when the task starts.
const sessionLoaded = async () => {
  const stored = await AsyncStorage.getItem('session');
  for (let attempt = 0; stored && attempt < 30 && !globalThis.localStorage?.getItem('session'); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
};

export const runBackgroundSync = async () => {
  await sessionLoaded();
  await syncWatchesIfDue().catch(() => {});
  await sendPending().catch(() => {});
  const status = await healthConnect.status();
  if (status.backgroundGranted) await syncWatch();
};

if (Platform.OS === 'android' && app_type === 'ACT' && hasHealthConnect) {
  AppRegistry.registerHeadlessTask(TASK, () => runBackgroundSync);
}
