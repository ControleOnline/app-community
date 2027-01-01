import {round} from '../scales/bytes';
import {toIsoLocal} from '../time';
import {clock, dateOf, heading, isDay, number, text} from './cells';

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
