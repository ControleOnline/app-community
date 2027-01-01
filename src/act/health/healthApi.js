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
/** Total of each day, {days: [{date, value|null}]}; `from` and `to` are YYYY-MM-DD, at most 31 days. */
export const fetchDailyTotals = ({type, from, to}) => api.fetch('health_daily_totals', {params: {type, from, to, tz: timeZone()}});
export const fetchGoals = () => api.fetch('health_goals');
export const saveGoals = goals => api.fetch('health_goals', {method: 'PUT', body: goals});
export const sendDeviceReport = body => api.fetch('health_device_reports', {method: 'POST', body});
export const renameDevice = (id, name) => api.fetch(`health_devices/${id}`, {method: 'PUT', body: {name}});
export const removeDevice = id => api.fetch(`health_devices/${id}`, {method: 'DELETE'});

const members = response => response?.member || response?.['hydra:member'] || (Array.isArray(response) ? response : []);

const PAGE = 500;

/**
 * Measurements since `after` (ISO, UTC), or the whole history. Newest first. `type` and `device` (id)
 * are optional filters; from `limit` rows on, the older ones are left out.
 */
export const fetchMetrics = async ({type, after, device, limit = Infinity}) => {
  const rows = [];
  let size = 0;
  for (let page = 1; ; page++) {
    const params = {itemsPerPage: PAGE, page, 'order[measuredAt]': 'desc'};
    if (type) params.type = type;
    if (device) params.healthDevice = device;
    if (after) params['measuredAt[after]'] = after;
    const batch = members(await api.fetch('health_metrics', {params}));
    rows.push(...batch);
    // The server may cap the page below what was asked: a page shorter than the first one is the last.
    size = size || batch.length;
    if (!batch.length || batch.length < size || rows.length >= limit) return rows;
  }
};

/** Instant of the first measurement of a type, or null. */
export const fetchOldest = async type => {
  const [row] = members(await api.fetch('health_metrics', {params: {type, itemsPerPage: 1, page: 1, 'order[measuredAt]': 'asc'}}));
  return row ? new Date(row.measuredAt).getTime() : null;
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

export const deleteMetric = id => api.fetch(`health_metrics/${id}`, {method: 'DELETE'});

export const fetchDevices = () => api.fetch('health_devices').then(members);
