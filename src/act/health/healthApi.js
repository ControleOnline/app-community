import {env} from '@env';
import {api} from '@controleonline/ui-common/src/api';
import {readSession} from '../../session/sessionScope';
import {timeZone} from './time';

export const currentPersonId = () => {
  const session = readSession(env);
  return String(session?.people?.id || session?.people || session?.id || '').replace(/\D/g, '');
};

export const syncMetrics = body => api.fetch('health_metrics/sync', {method: 'POST', body});
export const fetchSummary = () => api.fetch('health_summary', {params: {tz: timeZone()}});
export const fetchGoals = () => api.fetch('health_goals');
export const saveGoals = goals => api.fetch('health_goals', {method: 'PUT', body: goals});
export const sendDeviceReport = body => api.fetch('health_device_reports', {method: 'POST', body});
export const renameDevice = (id, name) => api.fetch(`health_devices/${id}`, {method: 'PUT', body: {name}});
export const removeDevice = id => api.fetch(`health_devices/${id}`, {method: 'DELETE'});

const members = response => response?.member || response?.['hydra:member'] || (Array.isArray(response) ? response : []);

const PAGE = 500;

/** Every measurement of one type since `after` (ISO, UTC), or the whole history. Newest first. */
export const fetchMetrics = async ({type, after}) => {
  const rows = [];
  let size = 0;
  for (let page = 1; ; page++) {
    const params = {type, itemsPerPage: PAGE, page, 'order[measuredAt]': 'desc'};
    if (after) params['measuredAt[after]'] = after;
    const batch = members(await api.fetch('health_metrics', {params}));
    rows.push(...batch);
    // The server may cap the page below what was asked: a page shorter than the first one is the last.
    size = size || batch.length;
    if (!batch.length || batch.length < size) return rows;
  }
};

/** The logged person's own record: name, contact and birth date, exactly as registered. */
export const fetchPerson = async () => {
  const personId = currentPersonId();
  const people = `/people/${personId}`;
  const [person, phones, emails] = await Promise.all([
    api.fetch(`people/${personId}`),
    api.fetch('phones', {params: {people}}).then(members),
    api.fetch('emails', {params: {people}}).then(members),
  ]);
  return {person, phones, emails};
};

export const fetchDevices = () => api.fetch('health_devices').then(members);
