import {round} from '../scales/bytes';
import {toIsoLocal} from '../time';

// File exported by OKOK: some lines about the person with the period ("2023-08-15 ~ 2025-03-10(573Dia)"),
// a heading in Portuguese and one weighing per line, newest first. Its dates have no year.
const COLUMNS = {
  data: 'date',
  tempo: 'time',
  hora: 'time',
  peso: 'weight',
  imc: 'bmi',
  'percentagem de gordura': 'body_fat',
  'percentual de gordura': 'body_fat',
  // The muscle On Act estimates is the skeletal one; OKOK's total muscle mass is another measure.
  'peso da massa muscular esqueletica': 'muscle_mass',
  'peso da agua': 'body_water_mass',
  metabolismo: 'basal_metabolic_rate',
  ossos: 'bone_mass',
  lbm: 'lean_body_mass',
  idade: 'age',
};
const LIMITS = {
  weight: [2, 500],
  bmi: [5, 200],
  body_fat: [1, 99],
  muscle_mass: [1, 500],
  body_water_mass: [1, 500],
  basal_metabolic_rate: [100, 10000],
  bone_mass: [0.1, 50],
  lean_body_mass: [1, 500],
};
const UNITS = {weight: 'kg', muscle_mass: 'kg', body_water_mass: 'kg', bone_mass: 'kg', lean_body_mass: 'kg', body_fat: '%', basal_metabolic_rate: 'kcal'};
const HEADING_LINES = 20;
const PERIOD = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\s*[~～]\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/;

const text = cell => (cell === null || cell === undefined ? '' : String(cell).trim());
const plain = cell =>
  text(cell)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** "Peso(Kg)" -> {name: 'peso', unit: 'kg'} */
const heading = cell => {
  const [, name, unit = ''] = plain(cell).match(/^([^(（]*)(?:[(（]([^)）]*)[)）])?/) || [];
  return {name: (name || '').replace(/\s+/g, ' ').trim(), unit: unit.trim()};
};

const number = cell => {
  if (typeof cell === 'number') return cell;
  const value = text(cell).replace(/\s*(kg|%|kcal)$/i, '').replace(',', '.');
  return /^[+-]?\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
};

const fromSerial = serial => {
  const date = new Date(Math.round((serial - 25569) * 86400) * 1000);
  return {
    year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(),
    ...(serial % 1 ? {hour: date.getUTCHours(), minute: date.getUTCMinutes()} : {}),
  };
};

const clock = cell => {
  if (typeof cell === 'number' && cell >= 0 && cell < 1) {
    const minutes = Math.round(cell * 1440);
    return {hour: Math.floor(minutes / 60), minute: minutes % 60};
  }
  const [, hour, minute] = text(cell).match(/(?:^|\s)(\d{1,2}):(\d{2})(?::\d{2})?$/) || [];
  return hour !== undefined && hour < 24 && minute < 60 ? {hour: Number(hour), minute: Number(minute)} : null;
};

/** With the year when the file has it; without it, `year` stays undefined and is asked (see years.js). */
const dateOf = cell => {
  if (typeof cell === 'number') return cell > 20000 && cell < 100000 ? fromSerial(cell) : null;
  const value = text(cell);
  let match = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/);
  if (match) return {year: Number(match[1]), month: Number(match[2]), day: Number(match[3])};
  match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D|$)/);
  if (match) return {year: Number(match[3]), month: Number(match[2]), day: Number(match[1])};
  match = value.match(/^(\d{1,2})-(\d{1,2})$/);
  return match ? {month: Number(match[1]), day: Number(match[2])} : null;
};

const isDay = ({year = 2024, month, day}) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const periodOf = rows => {
  for (const row of rows) {
    for (const cell of row || []) {
      const match = text(cell).match(PERIOD);
      if (match) {
        const [year, month, day, endYear, endMonth, endDay] = match.slice(1).map(Number);
        return {start: {year, month, day}, end: {year: endYear, month: endMonth, day: endDay}};
      }
    }
  }
  return null;
};

const findHeading = rows => {
  for (let index = 0; index < Math.min(rows.length, HEADING_LINES); index++) {
    const columns = {};
    (rows[index] || []).forEach((cell, column) => {
      const {name, unit} = heading(cell);
      const field = Object.hasOwn(COLUMNS, name) ? COLUMNS[name] : null;
      if (!field || columns[field] !== undefined) return;
      // Another unit would become a wrong number: the column is left out.
      if (UNITS[field] && unit && unit !== UNITS[field]) return;
      columns[field] = column;
    });
    if (columns.date !== undefined && columns.weight !== undefined) return {index, columns};
  }
  return null;
};

/** Rows -> {period, entries, rejected}; null when the file is not the one OKOK exports. */
export const parseOkok = rows => {
  const found = findHeading(rows);
  if (!found) return null;
  const {index, columns} = found;
  const entries = [];
  const rejected = [];
  rows.slice(index + 1).forEach((row, offset) => {
    const line = index + offset + 2;
    if (!(row || []).some(cell => text(cell))) return;
    const date = dateOf(row[columns.date]);
    if (!date || !isDay(date)) return rejected.push({line, reason: 'date'});
    const time = (columns.time === undefined ? null : clock(row[columns.time])) || clock(row[columns.date]) || (date.hour === undefined ? null : date);
    if (!time) return rejected.push({line, reason: 'time'});
    const values = {};
    Object.entries(LIMITS).forEach(([type, [min, max]]) => {
      const value = columns[type] === undefined ? NaN : number(row[columns[type]]);
      if (value >= min && value <= max) values[type] = round(value);
    });
    if (!values.weight) return rejected.push({line, reason: 'weight'});
    const age = columns.age === undefined ? NaN : number(row[columns.age]);
    return entries.push({line, ...date, hour: time.hour, minute: time.minute, age: age > 0 ? age : null, values});
  });
  return {period: periodOf(rows.slice(0, index)), entries, rejected};
};

const two = value => String(value).padStart(2, '0');

/** Entries with their years confirmed -> weighings ready to compare and send. */
export const toWeighings = (entries, now = Date.now()) => {
  const weighings = [];
  const rejected = [];
  entries.forEach(({line, year, month, day, hour, minute, values}) => {
    if (!isDay({year, month, day})) return rejected.push({line, reason: 'date'});
    const at = new Date(year, month - 1, day, hour, minute).getTime();
    if (at > now || year < 2000) return rejected.push({line, reason: 'future'});
    // Same file, same year -> same id, so importing it again never adds anything.
    const externalId = `okok:${year}${two(month)}${two(day)}${two(hour)}${two(minute)}:${Math.round(values.weight * 100)}`;
    const measuredAt = toIsoLocal(at);
    return weighings.push({
      at,
      metrics: Object.entries(values).map(([type, value]) => ({type, value, measuredAt, externalId})),
    });
  });
  return {weighings, rejected};
};
