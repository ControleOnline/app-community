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
export const removeDevice = id => api.fetch(`health_devices/${id}`, {method: 'DELETE'});

const members = response => response?.member || response?.['hydra:member'] || (Array.isArray(response) ? response : []);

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
