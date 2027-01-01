// Pure parts of the agenda: a record of the day split by subject, and the grid of a month.
export const SUBJECTS = ['measures', 'food', 'training', 'medication', 'symptoms'];
const TEXTS = {food: 'food', training: 'training', medication: 'medication', symptoms: 'symptoms', notes: 'notes', sources: 'sources'};

const two = value => String(value).padStart(2, '0');
export const dayText = (year, month, day) => `${year}-${two(month + 1)}-${two(day)}`;
export const today = (now = new Date()) => dayText(now.getFullYear(), now.getMonth(), now.getDate());
/** "2026-12-30" -> "30/12/2026", without going through a time zone. */
export const showDay = day => String(day || '').slice(0, 10).split('-').reverse().join('/');

/** "30/12/2026" -> "2026-12-30"; null when it does not exist or is in the future. */
export const parseDay = (written, limit = today()) => {
  const [, day, month, year] = String(written || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) || [];
  if (!year || Number(year) < 1900) return null;
  const date = new Date(Number(year), month - 1, Number(day));
  if (date.getMonth() !== month - 1 || date.getDate() !== Number(day)) return null;
  const value = dayText(date.getFullYear(), date.getMonth(), date.getDate());
  return value <= limit ? value : null;
};

/** Subjects of a record with something written: [{subject, text}|{subject, measures, glucose}]. */
export const sectionsOf = entry => {
  const sections = [];
  const hasGlucose = entry.glucose !== null && entry.glucose !== undefined && entry.glucose !== '';
  if (Object.keys(entry.measures || {}).length || hasGlucose) {
    sections.push({subject: 'measures', measures: entry.measures || {}, glucose: hasGlucose ? entry.glucose : null});
  }
  Object.entries(TEXTS).forEach(([field, subject]) => {
    if (entry[field]) sections.push({subject, text: entry[field]});
  });
  return sections;
};

/** Days with the sections that pass the filter (empty: all), newest first. */
export const daysOf = (entries, filters = []) => {
  const days = new Map();
  entries.forEach(entry => {
    const sections = sectionsOf(entry).filter(({subject}) => !filters.length || filters.includes(subject));
    if (!sections.length) return;
    if (!days.has(entry.date)) days.set(entry.date, []);
    days.get(entry.date).push({entry, sections});
  });
  return [...days].map(([day, records]) => ({day, records})).sort((a, b) => b.day.localeCompare(a.day));
};

/** Weeks of a month starting on Monday; null fills the days of the neighbours. */
export const monthGrid = (year, month) => {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(offset).fill(null), ...Array.from({length: count}, (_, index) => index + 1)];
  while (cells.length % 7) cells.push(null);
  return Array.from({length: cells.length / 7}, (_, week) => cells.slice(week * 7, week * 7 + 7));
};

/** What the import brings that the agenda does not have. The same position of the sheet is the same record. */
export const splitKnown = (entries, existing) => {
  const ids = new Set(existing.map(({externalId}) => externalId));
  const fresh = entries.filter(({externalId}) => !ids.has(externalId));
  return {fresh, known: entries.length - fresh.length};
};
