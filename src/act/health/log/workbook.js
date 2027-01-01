import {dateOf, heading, isDay, number, plain, text} from '../import/cells';
import {CONDITIONS, CONDITION_LABELS, conditionLine} from './conditions';

// The person's own follow-up spreadsheet: one sheet per subject. Each sheet is recognized by its
// heading, never by position; what is not recognized is named in the preview and stays out.
const HEADING_LINES = 15;
const MAX_TEXT = 10000;
const MAX_ITEMS = 500;

const find = (rows, columns, required) => {
  for (let index = 0; index < Math.min(rows.length, HEADING_LINES); index++) {
    const found = {};
    const others = [];
    (rows[index] || []).forEach((cell, column) => {
      const {name} = heading(cell);
      if (!name) return;
      const field = Object.keys(columns).find(key => found[key] === undefined && columns[key].test(name));
      if (field) found[field] = column;
      else others.push({column, name: text(cell)});
    });
    if (required.every(field => found[field] !== undefined)) return {index, columns: found, others};
  }
  return null;
};

const MEASURES = {weight: [/^peso$/, 2, 500, 'Peso'], waist: [/^cintura/, 20, 300, 'Cintura'], biceps: [/^biceps/, 5, 100, 'Bíceps'], thigh: [/^coxa/, 10, 200, 'Coxa']};
const TEXTS = {
  medication: /^medica/, food: /^alimenta/, training: /^treino/, symptoms: /^sintoma/, notes: /^observa/, sources: /^fonte/,
};
const DIARY = {
  date: /^data$/, ...Object.fromEntries(Object.entries(MEASURES).map(([type, [pattern]]) => [type, pattern])), ...TEXTS, glucose: /^glicemia/,
};

const two = value => String(value).padStart(2, '0');
export const isoDay = ({year, month, day}) => `${year}-${two(month)}-${two(day)}`;
const isEmptyRow = row => !(row || []).some(cell => text(cell));

/** "35,5 contraído" -> {value: 35.5, condition: 'contraído'}; only what is written in the cell itself. */
const withCondition = (type, written) => {
  const [, amount, word] = plain(written).match(/^([\d.,]+)\s*(?:cm)?\s*\(?(relaxado|contraido)\)?$/) || [];
  return amount && type in CONDITION_LABELS ? {value: number(amount), condition: CONDITIONS.find(condition => plain(condition) === word)} : null;
};

/** One record per line. Nothing written is lost: a measure that is not a number and a column we do not know go to the notes as they are. */
const readDiary = ({rows, texts}, {index, columns, others}, today) => {
  const entries = [];
  const rejected = [];
  const perDay = new Map();
  rows.slice(index + 1).forEach((row, offset) => {
    const at = index + 1 + offset;
    const line = at + 1;
    if (isEmptyRow(row)) return;
    const written = field => (columns[field] === undefined ? '' : text(texts[at]?.[columns[field]]));
    const date = dateOf(row[columns.date]);
    if (!date?.year || !isDay(date)) {
      rejected.push({line, reason: 'date'});
      return;
    }
    const day = isoDay(date);
    // The position in the day counts every line, so correcting one does not change the others.
    const position = (perDay.get(day) || 0) + 1;
    perDay.set(day, position);
    if (day > today) {
      rejected.push({line, reason: 'future'});
      return;
    }
    const entry = {externalId: `sheet:${day}:${position}`, date: day};
    const loose = [];
    const measures = {};
    Object.entries(MEASURES).forEach(([type, [, min, max, label]]) => {
      if (!written(type)) return;
      const read = withCondition(type, written(type)) || {value: number(row[columns[type]])};
      if (read.value >= min && read.value <= max) {
        measures[type] = Math.round(read.value * 100) / 100;
        if (read.condition) loose.push(conditionLine(type, read.condition));
      }
      else loose.push(`${label}: ${written(type)}`);
    });
    if (Object.keys(measures).length) entry.measures = measures;
    Object.keys(TEXTS).forEach(field => {
      if (written(field)) entry[field] = written(field);
    });
    if (written('glucose')) {
      const value = number(row[columns.glucose]);
      entry.glucose = value > 0 ? value : written('glucose');
    }
    others.forEach(({column, name}) => {
      const value = text(texts[at]?.[column]);
      if (value) loose.push(`${name}: ${value}`);
    });
    if (loose.length) entry.notes = [entry.notes, ...loose].filter(Boolean).join('\n');
    if (Object.keys(entry).length === 2) return;
    if (Object.values(entry).some(value => typeof value === 'string' && value.length > MAX_TEXT)) rejected.push({line, reason: 'long'});
    else entries.push(entry);
  });
  return {entries, rejected};
};

const FOOD_NUMBERS = {kcal: /^(kcal|calorias)$/, protein: /^proteina/, carbs: /^carboidrato/, fat: /^gordura/};
const WEEKDAYS = ['segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo'];
const weekday = value => WEEKDAYS.findIndex(name => plain(value).startsWith(name)) + 1 || null;

/** "Segunda e quinta" -> [1, 4]; anything else stays as text in the note. */
const weekdays = value => {
  const words = plain(value).split(/[^a-z]+/).filter(word => word && !['e', 'feira'].includes(word));
  const days = words.map(word => WEEKDAYS.findIndex(name => name === word || (word.length === 3 && name.startsWith(word))) + 1);
  return days.length && days.every(Boolean) ? [...new Set(days)].sort() : null;
};

const isTotal = value => /^(sub)?tota(l|is)\b/.test(plain(value));

/** Numbers go to their fields; what is written in another way keeps its text in the note. */
const withNumbers = (item, fields, read) => {
  const note = [read('note').text];
  fields.forEach(([field, label]) => {
    const {raw, text: written} = read(field);
    if (!written) return;
    const value = number(raw);
    if (value >= 0) item[field] = value;
    else note.push(`${label}: ${written}`);
  });
  const all = note.filter(Boolean).join('\n');
  return all ? {...item, note: all} : item;
};
const FOOD_FIELDS = [['kcal', 'kcal'], ['protein', 'Proteína'], ['carbs', 'Carboidrato'], ['fat', 'Gordura']];

const PLANS = [
  {
    type: 'meal_plan',
    columns: {meal: /^refeicao/, product: /^(produto|alimento)/, quantity: /^quantidade/, unit: /^unidade/, ...FOOD_NUMBERS, note: /^observa/},
    required: ['meal', 'product', 'quantity'],
    items: read => {
      // A merged cell names the meal only on its first line.
      const meal = {current: ''};
      return read((cell, emit) => {
        meal.current = cell('meal').text || meal.current;
        const product = cell('product').text;
        if (!product || isTotal(product) || isTotal(cell('meal').text)) return;
        emit(withNumbers(
          {...(meal.current ? {meal: meal.current} : {}), product, ...(cell('unit').text ? {unit: cell('unit').text} : {})},
          [['quantity', 'Quantidade'], ...FOOD_FIELDS], cell,
        ));
      });
    },
  },
  {
    type: 'foods',
    columns: {product: /^(produto|alimento)/, base: /^base/, ...FOOD_NUMBERS, note: /^observa/},
    required: ['product', 'base'],
    items: read => read((cell, emit) => {
      const product = cell('product').text;
      if (!product || isTotal(product)) return;
      const written = cell('base').text;
      const base = plain(written).replace(/\s/g, '');
      const known = base === '100g' || base === '100ml';
      const item = withNumbers({product, ...(known ? {base} : {})}, FOOD_FIELDS, cell);
      emit(known || !written ? item : {...item, note: [item.note, `Base: ${written}`].filter(Boolean).join('\n')});
    }),
  },
  {
    type: 'protocol',
    columns: {product: /^produto/, weeklyAmount: /^quantidade semanal/, concentration: /^concentra/, days: /^dias/, note: /^observa/},
    required: ['product', 'weeklyAmount'],
    items: read => read((cell, emit) => {
      const product = cell('product').text;
      if (!product) return;
      const days = weekdays(cell('days').text);
      const note = [cell('note').text, !days && cell('days').text ? `Dias de aplicação: ${cell('days').text}` : ''].filter(Boolean).join('\n');
      emit({
        product,
        ...(cell('weeklyAmount').text ? {weeklyAmount: cell('weeklyAmount').text} : {}),
        ...(cell('concentration').text ? {concentration: cell('concentration').text} : {}),
        ...(days ? {days} : {}),
        ...(note ? {note} : {}),
      });
    }),
  },
  {
    type: 'training',
    columns: {weekday: /^dia/, kind: /^tipo/, total: /^total/, duration: /^duracao/, intensity: /^intensidade/, note: /^observa/},
    required: ['weekday'],
    items: (read, others) => read((cell, emit, column) => {
      const day = weekday(cell('weekday').text);
      if (!day) return;
      const details = [['kind', 'Tipo'], ['total', 'Total'], ['duration', 'Duração'], ['intensity', 'Intensidade']]
        .filter(([field]) => cell(field).text)
        .map(([field, label]) => `${label}: ${cell(field).text}`);
      const note = [...details, cell('note').text].filter(Boolean).join('\n');
      const groups = others.filter(other => column(other.column)).map(other => ({weekday: day, muscleGroup: other.name, exercises: column(other.column)}));
      const items = groups.length ? groups : [{weekday: day}];
      items.forEach((item, index) => emit(!index && note ? {...item, note} : item));
    }),
  },
];

const readPlan = (sheet, definition, {index, columns, others}) => {
  const items = [];
  const read = visit => sheet.rows.slice(index + 1).forEach((row, offset) => {
    if (isEmptyRow(row)) return;
    const written = column => text(sheet.texts[index + 1 + offset]?.[column]);
    visit(
      field => (columns[field] === undefined ? {raw: null, text: ''} : {raw: row[columns[field]], text: written(columns[field])}),
      item => items.push(item), written,
    );
  });
  definition.items(read, others);
  return items;
};

/**
 * Sheets -> tabs of the preview, in the order of the file: {name, kind: 'diary'|'plan'|'other', ...}.
 * `today` is YYYY-MM-DD. A plan has no date in the file: it is asked ("em vigor desde").
 */
export const readTabs = (sheets, today) =>
  sheets.map(sheet => {
    const diary = find(sheet.rows, DIARY, ['date', 'weight']);
    if (diary) return {name: sheet.name, kind: 'diary', ...readDiary(sheet, diary, today)};
    for (const definition of PLANS) {
      const found = find(sheet.rows, definition.columns, definition.required);
      if (!found) continue;
      const items = readPlan(sheet, definition, found);
      // The weekday column alone is too little to call a sheet a training plan.
      if (items.length) return {name: sheet.name, kind: 'plan', type: definition.type, items: items.slice(0, MAX_ITEMS), left: Math.max(0, items.length - MAX_ITEMS)};
    }
    return {name: sheet.name, kind: 'other'};
  });

const withoutLine = (notes, type) => (notes || '').split('\n').filter(line => !CONDITIONS.some(condition => line === conditionLine(type, condition))).join('\n');

/**
 * What the person changed in the preview of a record: `off` are measures kept only as text, out of the
 * charts; `conditions` is how each tape measure was taken (null: not informed).
 */
export const applyChoice = (entry, {off = {}, conditions = {}} = {}) => {
  const measures = {...entry.measures};
  let {notes} = entry;
  const add = line => {
    notes = [notes, line].filter(Boolean).join('\n');
  };
  Object.keys(CONDITION_LABELS).forEach(type => {
    if (!(type in conditions) || measures[type] === undefined) return;
    notes = withoutLine(notes, type);
    if (conditions[type]) add(conditionLine(type, conditions[type]));
  });
  Object.entries(MEASURES).forEach(([type, [, , , label]]) => {
    if (!off[type] || measures[type] === undefined) return;
    add(`${label}: ${String(measures[type]).replace('.', ',')} ${type === 'weight' ? 'kg' : 'cm'}`);
    delete measures[type];
  });
  const {measures: _, notes: __, ...rest} = entry;
  return {...rest, ...(Object.keys(measures).length ? {measures} : {}), ...(notes ? {notes} : {})};
};

/** The chosen tabs as the API expects them; plans start on the day the person informed. */
export const toPayload = (tabs, validFrom) => ({
  entries: tabs.filter(({kind}) => kind === 'diary').flatMap(({entries}) => entries),
  plans: tabs.filter(({kind}) => kind === 'plan').map(({type, name, items}) => ({
    externalId: `sheet:${type}:${validFrom}`, type, name, validFrom, validTo: null, items,
  })),
});
