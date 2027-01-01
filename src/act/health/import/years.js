// OKOK writes only month and day. The years come from the period of the file and from the order of the
// lines; what those cannot tell apart is returned with every possible year, for the person to choose.
const LONG_GAP_DAYS = 60;
const YEARS_WITHOUT_PERIOD = 3;

const key = ({month, day}) => month * 100 + day;
const dayNumber = (entry, year) => Date.UTC(year, entry.month - 1, entry.day) / 86400000;

/** The latest year each line may have, walking back from the newest. */
const latestYears = (entries, newestYear, endKey = 9999) => {
  let year = newestYear;
  let previous = endKey;
  return entries.map(entry => {
    if (entry.year) year = entry.year;
    else if (key(entry) > previous) year--;
    previous = key(entry);
    return year;
  });
};

/** The earliest year each line may have, walking forward from the start of the period. */
const earliestYears = (entries, {start, end}) => {
  let year = start.year;
  let previous = key(start);
  const years = [...entries]
    .reverse()
    .map(entry => {
      if (entry.year) year = entry.year;
      else if (key(entry) < previous) year++;
      previous = key(entry);
      return year;
    })
    .reverse();
  // The period goes from the first to the last weighing: on its own last day there is no doubt.
  if (key(entries[0]) === key(end)) years[0] = end.year;
  return years;
};

/** Possible years of each line when the file is in this order; null when the dates cannot be in it. */
const walk = (entries, period, newestYear) => {
  const latest = latestYears(entries, period?.end.year ?? newestYear, period ? key(period.end) : undefined);
  if (!period) return {entries, latest, earliest: latest.map((year, index) => (entries[index].year || !index ? year : year - YEARS_WITHOUT_PERIOD))};
  const last = entries.length - 1;
  if (key(entries[last]) === key(period.start) && latest[last] >= period.start.year) latest[last] = period.start.year;
  const earliest = earliestYears(entries, period);
  return latest.some((year, index) => year < earliest[index]) ? null : {entries, latest, earliest};
};

/** OKOK writes the newest first, but the other order is accepted when it is the one that makes sense. */
const inFileOrder = (entries, period, newestYear) => {
  const asWritten = walk(entries, period, newestYear);
  const reversed = [...entries].reverse();
  if (period) return asWritten || walk(reversed, period, newestYear);
  let down = 0;
  let up = 0;
  entries.slice(1).forEach((entry, index) => {
    const [before, now] = [entries[index], entry].map(item => (item.year || 0) * 10000 + key(item));
    if (now < before) down++;
    if (now > before) up++;
  });
  return up > down + 1 || (up > down && entries.every(({year}) => year)) ? walk(reversed, period, newestYear) : asWritten;
};

const yearsBetween = (from, to) => Math.floor((to - from) / 365.25);

/** OKOK repeats the age of each weighing: when it changes along the file, it may tell the year. */
const yearByAge = (block, newest, options) => {
  if (!newest.age || !block.entries[0].age) return null;
  const fits = options.filter(year =>
    block.entries.every(entry => {
      const passed = yearsBetween(dayNumber(entry, year), dayNumber(newest, newest.chosen));
      const aged = newest.age - entry.age;
      return aged === passed || aged === passed + 1;
    }),
  );
  return fits.length === 1 ? fits[0] : null;
};

export const needsYear = ({entries, period}) => !period && entries.some(entry => !entry.year);

/**
 * {blocks, error}. Each block is a run of weighings of one year: `options` has the possible years
 * (one when there is no doubt) and `year` the proposed one. Without a period the newest year is asked.
 */
export const proposeYears = ({entries, period}, newestYear) => {
  if (!entries.length) return {blocks: []};
  const found = inFileOrder(entries, period, newestYear);
  // Out of order or outside its own period: any year would be a guess.
  if (!found) return {blocks: [], error: 'order'};
  const {entries: ordered, latest, earliest} = found;

  const blocks = [];
  ordered.forEach((entry, index) => {
    const current = blocks[blocks.length - 1];
    const before = ordered[index - 1];
    const doubt = latest[index] !== earliest[index];
    const gap = before ? dayNumber(before, latest[index - 1]) - dayNumber(entry, latest[index]) : 0;
    if (current && current.latest === latest[index] && current.earliest === earliest[index] && !(doubt && gap > LONG_GAP_DAYS)) {
      current.entries.push(entry);
    } else blocks.push({latest: latest[index], earliest: earliest[index], entries: [entry]});
  });

  const ages = new Set(ordered.map(entry => entry.age));
  const newest = {...ordered[0], chosen: latest[0]};
  const proposed = blocks.map(block => {
    const options = [];
    for (let year = block.latest; year >= block.earliest; year--) options.push(year);
    const byAge = options.length > 1 && ages.size > 1 ? yearByAge(block, newest, options) : null;
    return {entries: block.entries, options, year: byAge || block.latest, byAge: Boolean(byAge), doubt: options.length > 1};
  });
  return {blocks: proposed.reduce((list, block, index) => (block.byAge ? chooseYear(list, index, block.year) : list), proposed)};
};

const inOrder = (newer, older) =>
  older.year < newer.year || (older.year === newer.year && key(older.entries[0]) <= key(newer.entries[newer.entries.length - 1]));

/** Changes one block; the others move only what is needed to keep the order of the file. */
export const chooseYear = (blocks, index, year) => {
  const next = blocks.map(block => ({...block}));
  next[index].year = year;
  for (let at = index + 1; at < next.length; at++) {
    const fit = next[at].options.find(option => option <= next[at].year && inOrder(next[at - 1], {...next[at], year: option}));
    if (fit !== undefined) next[at].year = fit;
  }
  for (let at = index - 1; at >= 0; at--) {
    const fit = [...next[at].options].reverse().find(option => option >= next[at].year && inOrder({...next[at], year: option}, next[at + 1]));
    if (fit !== undefined) next[at].year = fit;
  }
  return next;
};

export const isOrdered = blocks => blocks.every((block, index) => !index || inOrder(blocks[index - 1], block));

export const applyYears = blocks => blocks.flatMap(({entries, year}) => entries.map(entry => ({...entry, year: entry.year || year})));
