import {loadXlsx} from './loadXlsx';

// Bytes of a spreadsheet chosen by the person -> plain rows. The file is untrusted: size, type and
// unpacked size are checked before the parser runs, and only values are read (no formulas, styles or macros).
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 20000;
const MAX_SHEETS = 20;
const MAX_UNPACKED_BYTES = 60 * 1024 * 1024;

const fail = code => {
  throw Object.assign(new Error(code), {code});
};

const startsWith = (bytes, signature) => signature.every((value, index) => bytes[index] === value);
const isXls = bytes => startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]);
const isZip = bytes => startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);

/** Declared size of everything inside an .xlsx, from the entries of its directory. */
const unpackedSize = bytes => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let total = 0;
  for (let at = 0; at + 46 <= bytes.length; at++) {
    if (bytes[at] === 0x50 && view.getUint32(at, true) === 0x02014b50) total += view.getUint32(at + 24, true);
  }
  return total;
};

const utf8 = bytes => {
  try {
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    // Excel in Portuguese saves .csv in Windows-1252.
    let text = '';
    for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
    return text;
  }
};

/** Separator of the file: the one that appears most in its first lines, outside quotes. */
const separatorOf = text => {
  const head = text.slice(0, 4000).replace(/"[^"]*"/g, '');
  return [';', '\t', ','].reduce((best, mark) => (head.split(mark).length > head.split(best).length ? mark : best));
};

export const parseCsv = source => {
  const text = source.replace(/^\uFEFF/, '');
  const separator = separatorOf(text);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let at = 0; at < text.length && rows.length < MAX_ROWS; at++) {
    const char = text[at];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[at + 1] === '"') cell += text[++at];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === separator) endCell();
    else if (char === '\n') endRow();
    else if (char !== '\r') cell += char;
  }
  if (cell || row.length) endRow();
  return rows;
};

const readWorkbook = async bytes => {
  const {read, utils} = await loadXlsx();
  const book = read(bytes, {type: 'array', dense: true, sheetRows: MAX_ROWS, cellFormula: false, cellHTML: false, bookVBA: false});
  const rowsOf = (name, raw) => utils.sheet_to_json(book.Sheets[name], {header: 1, raw, defval: null, blankrows: true});
  // `texts` is each cell as the person sees it: a date or a number inside a text column keeps its form.
  return book.SheetNames.slice(0, MAX_SHEETS).map(name => ({name, rows: rowsOf(name, true), texts: rowsOf(name, false)}));
};

/** Every sheet, each as {name, rows, texts}; a .csv is one sheet without a name. */
export const readSheets = async bytes => {
  if (!bytes?.length) fail('empty');
  if (bytes.length > MAX_FILE_BYTES) fail('too_big');
  if (isZip(bytes) && unpackedSize(bytes) > MAX_UNPACKED_BYTES) fail('too_big');
  if (!isXls(bytes) && !isZip(bytes)) {
    // Text never has a zero byte: anything that does is another kind of file.
    if (bytes.subarray(0, 4096).includes(0)) fail('unreadable');
    const rows = parseCsv(utf8(bytes));
    return [{name: '', rows, texts: rows}];
  }
  try {
    return await readWorkbook(bytes);
  } catch {
    return fail('unreadable');
  }
};

/** Rows of the first sheet. Rejects with `code`: too_big, empty or unreadable. */
export const readSpreadsheet = async bytes => (await readSheets(bytes))[0]?.rows || [];
