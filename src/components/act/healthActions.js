import {Platform} from 'react-native';

export const HEALTH_ACTIONS = Object.freeze({scale: 'scale_read', watch: 'watch_sync'});

// Single entry point for the home buttons. On the phone this will read the BLE scale /
// Health Connect; on the web it will ask the phone to do it through POST /health_commands
// (Firebase data push). Until those land it only reports where the action would run.
export async function runHealthAction(action, platform = Platform.OS) {
  if (!Object.values(HEALTH_ACTIONS).includes(action)) {
    throw new Error(`Unknown health action "${action}"`);
  }

  return {action, channel: platform === 'web' ? 'remote' : 'device', status: 'pending_integration'};
}
