import {ACT_I18N, tAct} from './i18n';
import {formatDateTime} from './actFormat';

const pad = value => String(value).padStart(2, '0');
const clock = at => `${pad(new Date(at).getHours())}:${pad(new Date(at).getMinutes())}`;

const FAILURES = {
  bluetooth_off: ACT_I18N.scaleBluetoothOff,
  permission: ACT_I18N.watchNoPermission,
  unreachable: ACT_I18N.watchUnreachable,
};

/** What happened in the last visit to one watch, in one sentence or two. */
export const visitText = last => {
  if (!last) return tAct(ACT_I18N.watchNotRead);
  if (last.state !== 'connected') return tAct(FAILURES[last.reason] || ACT_I18N.watchUnreachable);
  if (last.time === 'set') return `${tAct(ACT_I18N.watchConnected)} ${tAct(ACT_I18N.watchTimeSet)} ${clock(last.timeAt)}.`;
  return `${tAct(ACT_I18N.watchConnected)} ${tAct(last.time === 'unconfirmed' ? ACT_I18N.watchTimeUnconfirmed : ACT_I18N.watchUnknownModel)}`;
};

export const watchDetails = ({battery, charging, version, contactAt}) =>
  [
    battery === undefined ? '' : `${tAct(ACT_I18N.battery)}: ${battery}%${charging ? ` (${tAct(ACT_I18N.charging)})` : ''}`,
    version ? `${tAct(ACT_I18N.version)}: ${version}` : '',
    contactAt ? `${tAct(ACT_I18N.lastContact)}: ${formatDateTime(contactAt)}` : '',
  ].filter(Boolean);
