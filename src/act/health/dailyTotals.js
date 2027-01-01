// Totals per day of what several devices count at the same time. The rule is the server's, for the same
// rows (HealthTotals in api-platform-health, which answers today's total in /health_summary), and the
// tests repeat its cases. When the API publishes /health_daily_totals, this file gives place to it.
//  1. inside one device, an interval overlapping a longer one is ignored;
//  2. devices that send short intervals complete each other: at the same time the highest value wins;
//  3. a device that sends the day as one total competes as a whole with that set;
//  4. sleep is never completed by another device.
const HOUR = 60 * 60 * 1000;
const DAY_TOTAL_MS = 6 * HOUR;

const overlaps = (a, b) => a.start === b.start || (a.start < b.end && b.start < a.end);
const length = span => span.end - span.start;
const sum = spans => spans.reduce((total, {value}) => total + value, 0);

const withoutOwnParts = spans => {
  const kept = [];
  [...spans]
    .sort((a, b) => length(b) - length(a) || b.value - a.value)
    .forEach(span => {
      if (!kept.some(other => overlaps(span, other))) kept.push(span);
    });
  return kept;
};

/** The most that intervals which do not overlap can add up to. */
const mostWithoutOverlap = spans => {
  const ordered = [...spans].sort((a, b) => a.end - b.end || a.start - b.start);
  const totals = [0];
  ordered.forEach((span, index) => {
    let low = 0;
    let high = index;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ordered[middle].end <= span.start && ordered[middle].start < span.start) low = middle + 1;
      else high = middle;
    }
    totals.push(Math.max(totals[index], totals[low] + span.value));
  });
  return totals[totals.length - 1];
};

/** `spans`: {value, start, end, device} of one type and one day. Null without data. */
export const bestTotal = (spans, {isSleep = false} = {}) => {
  if (!spans.length) return null;
  const devices = new Map();
  spans.forEach(span => {
    if (!devices.has(span.device)) devices.set(span.device, []);
    devices.get(span.device).push(span);
  });
  const candidates = [];
  const short = [];
  devices.forEach(items => {
    const kept = withoutOwnParts(items);
    if (!isSleep && Math.max(...kept.map(length)) < DAY_TOTAL_MS) short.push(...kept);
    else candidates.push(sum(kept));
  });
  if (short.length) candidates.push(mostWithoutOverlap(short));
  return Math.max(...candidates);
};

const deviceOf = ({healthDevice, source}) => healthDevice?.['@id'] || healthDevice?.id || healthDevice || source || '';

/** Local noon of the day a row counts for. A night starts at 18:00 of the day before. */
const dayOf = (at, isSleep) => {
  const date = new Date(at);
  if (isSleep && date.getHours() >= 18) date.setDate(date.getDate() + 1);
  return date.setHours(12, 0, 0, 0);
};

/** API rows of one type -> one point per day with data, oldest first. */
export const totalsByDay = (rows, type) => {
  const isSleep = type === 'sleep_duration';
  const days = new Map();
  rows.forEach(row => {
    const start = new Date(row.measuredAt).getTime();
    const value = Number(row.value);
    if (!Number.isFinite(start) || !Number.isFinite(value)) return;
    const end = row.endAt ? new Date(row.endAt).getTime() : start;
    const day = dayOf(start, isSleep);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push({value, start, end, device: deviceOf(row)});
  });
  return [...days].map(([at, spans]) => ({at, value: bestTotal(spans, {isSleep})})).sort((a, b) => a.at - b.at);
};
