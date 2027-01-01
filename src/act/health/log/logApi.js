import {api} from '@controleonline/ui-common/src/api';
import {timeZone} from '../time';

// Contract of /health_log, /health_plans and /health_imports (app-community#2498). Everything belongs to
// the logged person. Medicines and protocols are records only: nothing here calculates or suggests.
const PAGE = 500;
const MAX_ENTRIES = 200;
const MAX_PLANS = 20;
const MAX_BODY = 900 * 1024;

/** The server of this environment may not have these routes yet. */
export const isMissing = error => Number(error?.status || error?.code) === 404;

/** Every record between two days (YYYY-MM-DD), or the whole log. Newest first. */
export const fetchLog = async ({from, to} = {}) => {
  const entries = [];
  for (let page = 1; ; page++) {
    const params = {page, itemsPerPage: PAGE, ...(from ? {from} : {}), ...(to ? {to} : {})};
    const response = await api.fetch('health_log', {params});
    const batch = response?.entries || [];
    entries.push(...batch);
    if (!batch.length || entries.length >= (response.total ?? 0)) return entries;
  }
};

export const removeEntry = id => api.fetch(`health_log/${id}`, {method: 'DELETE'});
export const fetchPlans = async () => (await api.fetch('health_plans'))?.plans || [];
export const fetchLogImports = async () => (await api.fetch('health_imports'))?.imports || [];
export const undoLogImport = importId => api.fetch(`health_imports/${encodeURIComponent(importId)}`, {method: 'DELETE'});

/** Groups within the limits of the server, in number and in size. */
export const toChunks = (items, maxItems, maxSize = MAX_BODY) => {
  const chunks = [];
  let size = 0;
  items.forEach(item => {
    // Accents take two bytes; three leaves room to spare.
    const weight = JSON.stringify(item).length * 3;
    const last = chunks[chunks.length - 1];
    if (!last || last.length >= maxItems || size + weight > maxSize) {
      chunks.push([item]);
      size = weight;
    } else {
      last.push(item);
      size += weight;
    }
  });
  return chunks;
};

export const newImportId = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/**
 * Sends what was chosen. `job` keeps {importId, sent, created, existing, errors}: after a failure, the same
 * job goes on, and repeating a part changes nothing because each record has its own externalId.
 */
export const sendLogImport = async (job, {entries, plans}, onProgress = () => {}) => {
  const parts = [
    ...toChunks(entries, MAX_ENTRIES).map(chunk => ['health_log', {timezone: timeZone(), importId: job.importId, entries: chunk}]),
    ...toChunks(plans, MAX_PLANS).map(chunk => ['health_plans', {importId: job.importId, plans: chunk}]),
  ];
  while (job.sent < parts.length) {
    const [uri, body] = parts[job.sent];
    const response = await api.fetch(uri, {method: 'POST', body});
    // "updated" here is a part that had arrived before the connection fell.
    job.created += (response?.created || 0) + (response?.updated || 0);
    job.existing += response?.existing || 0;
    job.errors.push(...(response?.errors || []).map(({error}) => error));
    job.sent++;
    onProgress(job.sent / parts.length);
  }
  return job;
};
