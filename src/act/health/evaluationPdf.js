import {Directory, File, Paths} from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {loadPdfLib} from './loadPdfLib';

const A4 = [595.28, 841.89];
const MARGIN = 48;
const LINE = 24;

/** The standard fonts of a PDF have no other characters: an emoji in a name would stop the document. */
export const printable = text =>
  String(text ?? '').replace(/−/g, '-').replace(/[^\x20-\x7e -ÿ–—•…]/g, '').trim();

const hexColor = (hex, rgb) => {
  const [, r, g, b] = String(hex || '').match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i) || [];
  return r ? rgb(...[r, g, b].map(part => parseInt(part, 16) / 255)) : rgb(0, 0, 0);
};

const wrap = (text, font, size, width) => {
  const lines = [''];
  printable(text).split(/\s+/).forEach(word => {
    const next = `${lines[lines.length - 1]} ${word}`.trim();
    if (font.widthOfTextAtSize(next, size) <= width) lines[lines.length - 1] = next;
    else lines.push(word);
  });
  return lines;
};

/**
 * `report`: {title, lines: [], columns: [], sections: [{title, rows: [[..]]}], notes: []}, already in
 * words. Made on the phone: no health data goes to another service.
 */
export const buildPdf = async (report, color) => {
  const {PDFDocument, StandardFonts, rgb} = await loadPdfLib();
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.1);
  const grey = rgb(0.4, 0.4, 0.4);
  const accent = hexColor(color, rgb);
  const [width, height] = A4;
  const columnX = [MARGIN, 200, 300, 465];
  let page;
  let y;
  const newPage = () => {
    page = document.addPage(A4);
    page.drawRectangle({x: 0, y: height - 12, width, height: 12, color: accent});
    y = height - MARGIN - 12;
  };
  const room = needed => {
    if (y - needed < MARGIN) newPage();
  };
  const write = (text, {x = MARGIN, size = 11, font = regular, shade = ink} = {}) =>
    page.drawText(printable(text), {x, y, size, font, color: shade});

  newPage();
  document.setTitle(printable(report.title));
  write(report.title, {size: 22, font: bold});
  y -= 26;
  report.lines.forEach(text => {
    write(text, {shade: grey});
    y -= 16;
  });
  y -= 12;
  report.sections.forEach(({title, rows}) => {
    room(LINE * 3);
    write(title, {size: 13, font: bold, shade: accent});
    report.columns.forEach((text, index) => text && write(text, {x: columnX[index + 1], size: 9, shade: grey}));
    y -= 8;
    rows.forEach(cells => {
      room(LINE);
      page.drawLine({start: {x: MARGIN, y}, end: {x: width - MARGIN, y}, thickness: 0.5, color: rgb(0.85, 0.85, 0.85)});
      y -= 16;
      cells.forEach((text, index) => text && write(text, {x: columnX[index], font: index === 1 ? bold : regular}));
      y -= 8;
    });
    y -= 20;
  });
  report.notes.forEach(note => {
    const lines = wrap(note, regular, 9, width - 2 * MARGIN);
    room(lines.length * 12 + 6);
    lines.forEach(text => {
      write(text, {size: 9, shade: grey});
      y -= 12;
    });
    y -= 6;
  });
  return document.save();
};

/** Opens the sharing menu of the phone. The copy of the last document goes away when another is made. */
export const sharePdf = async (bytes, name) => {
  const folder = new Directory(Paths.cache, 'act-pdf');
  if (folder.exists) folder.delete();
  folder.create();
  const file = new File(folder, name);
  file.create();
  file.write(bytes);
  await Sharing.shareAsync(file.uri, {mimeType: 'application/pdf', UTI: 'com.adobe.pdf'});
};
