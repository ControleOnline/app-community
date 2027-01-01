// Cells of a spreadsheet, whatever the person's program wrote in them.
export const text = cell => (cell === null || cell === undefined ? '' : String(cell).trim());
export const plain = cell =>
  text(cell)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** "Peso(Kg)" -> {name: 'peso', unit: 'kg'} */
export const heading = cell => {
  const [, name, unit = ''] = plain(cell).match(/^([^(（]*)(?:[(（]([^)）]*)[)）])?/) || [];
  return {name: (name || '').replace(/\s+/g, ' ').trim(), unit: unit.trim()};
};

export const number = cell => {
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

export const clock = cell => {
  if (typeof cell === 'number' && cell >= 0 && cell < 1) {
    const minutes = Math.round(cell * 1440);
    return {hour: Math.floor(minutes / 60), minute: minutes % 60};
  }
  const [, hour, minute] = text(cell).match(/(?:^|\s)(\d{1,2}):(\d{2})(?::\d{2})?$/) || [];
  return hour !== undefined && hour < 24 && minute < 60 ? {hour: Number(hour), minute: Number(minute)} : null;
};

/** With the year when the file has it; without it, `year` stays undefined and is asked (see years.js). */
export const dateOf = cell => {
  if (typeof cell === 'number') return cell > 20000 && cell < 100000 ? fromSerial(cell) : null;
  const value = text(cell);
  let match = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/);
  if (match) return {year: Number(match[1]), month: Number(match[2]), day: Number(match[3])};
  match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D|$)/);
  if (match) return {year: Number(match[3]), month: Number(match[2]), day: Number(match[1])};
  match = value.match(/^(\d{1,2})-(\d{1,2})$/);
  return match ? {month: Number(match[1]), day: Number(match[2])} : null;
};

export const isDay = ({year = 2024, month, day}) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
