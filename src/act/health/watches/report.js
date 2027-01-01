import {fromHex, u16be} from '../scales/bytes';

// What the watch offered and answered, so that support can learn its protocol. It goes to the
// person's own account; the text to share carries no Bluetooth address.
const MAX_FRAMES = 200;
const MAX_ALIKE = 12; // a history has hundreds of equal frames: some, and always the last, are enough
const MAX_SHARED = 40;
const MAX_BYTES = 60 * 1024; // the API takes 64 KB

const short = uuid => String(uuid).replace(/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/i, '$1');

/** Watches repeat their own address inside some values, in either byte order. */
const hideAddress = address => {
  const plain = String(address).replace(/[^0-9a-f]/gi, '').toLowerCase();
  const reversed = (plain.match(/../g) || []).reverse().join('');
  return text => (plain.length === 12 ? String(text).toLowerCase().split(plain).join('<mac>').split(reversed).join('<mac>') : String(text));
};

export const createReport = address => {
  const hide = hideAddress(address);
  const started = Date.now();
  const frames = [];
  const notes = [];
  const alike = {};
  const last = {};
  let total = 0;
  let found = [];
  return {
    services: services => {
      found = services.map(({uuid, characteristics}) => ({
        uuid: short(uuid),
        characteristics: characteristics.map(item => ({uuid: short(item.uuid), properties: item.properties})),
      }));
    },
    frame: (direction, characteristic, hex) => {
      // The length tells the data of a history from its end and from an acknowledgement.
      const kind = `${direction} ${short(characteristic)} ${String(hex).slice(0, 2)} ${String(hex).length / 2}B`;
      alike[kind] = (alike[kind] || 0) + 1;
      total++;
      const entry = {n: total, ms: Date.now() - started, direction, characteristic: short(characteristic), hex: hide(hex)};
      if (alike[kind] === 1) frames.push({...entry, edge: true});
      else if (alike[kind] <= MAX_ALIKE && frames.length < MAX_FRAMES) frames.push(entry);
      last[kind] = entry;
    },
    note: text => notes.length < MAX_FRAMES && notes.push(hide(text)),
    build: ({state, reason, recognized, time, version, battery, info, settings, history}, at) => {
      const report = {
        at: at.toISOString(),
        utcOffsetMinutes: -at.getTimezoneOffset(),
        result: {state, reason, recognized, time, version, battery, info, settings, history},
        totalFrames: total,
        framesByKind: alike,
        services: found,
        // The last of each kind is there even when the limit left out the ones before it.
        frames: [...new Map([...frames, ...Object.values(last).map(entry => ({...entry, edge: true}))].map(entry => [entry.n, entry])).values()].sort((a, b) => a.n - b.n),
        notes,
      };
      const fits = () => JSON.stringify(report).length <= MAX_BYTES;
      if (!fits()) report.frames = report.frames.filter(({edge}) => edge);
      while (report.frames.length && !fits()) report.frames = report.frames.slice(0, -10);
      return report;
    },
  };
};

const two = value => String(value).padStart(2, '0');

/**
 * Steps, heart rate, oxygen and sleep are the person's own: the shared text keeps the date of a
 * frame, which shows a wrong clock, and hides its values. e5 is the live heart rate.
 */
const shown = ({direction, hex}) => {
  const head = hex.slice(0, 2);
  const size = hex.length / 2;
  const isEnd = /^(b2fd|f7fd|34fafd|3102)/.test(hex);
  if (direction !== 'in' || isEnd || size < 3 || /^3403/.test(hex) || !['b2', 'f7', '34', '31', '32', 'e5'].includes(head)) return hex;
  const from = /^34fa|^3101/.test(hex) ? 2 : 1;
  const bytes = fromHex(hex);
  const dated = size > from + 4 && head !== '32' && head !== 'e5';
  const date = dated ? ` ${u16be(bytes, from)}-${two(bytes[from + 2])}-${two(bytes[from + 3])}${head === '31' ? '' : ` hora ${two(bytes[from + 4])}`}` : '';
  return `${hex.slice(0, from * 2)}${date} … (${size} bytes)`;
};

const day = iso => iso.slice(0, 10);
const countLine = ([key, {state, packets, count, empty, wrongDate, wrongFrom, wrongTo, short}]) =>
  `${key}: ${state}, pacotes ${packets}, gravados ${count}, vazios ${empty}, data errada ${wrongDate}${wrongFrom ? ` (${day(wrongFrom)} a ${day(wrongTo)})` : ''}${short ? `, curtos ${short.length}` : ''}`;

/** First and last of every kind, then as many of the others as fit, in the order they came. */
const sharedFrames = frames => {
  const room = MAX_SHARED - frames.filter(({edge}) => edge).length;
  let used = 0;
  return frames.filter(({edge}) => edge || used++ < room);
};

/** Short text to copy or share when the report cannot reach the API. */
export const reportText = ({name, report, appVersion}) =>
  [
    `On Act ${appVersion}: diagnóstico do relógio ${name}`,
    `resultado: ${[report.result.state, report.result.reason, report.result.recognized ? 'família UTE' : 'modelo desconhecido', report.result.time]
      .filter(Boolean)
      .join(', ')}`,
    ...(report.result.version ? [`versão: ${report.result.version}`] : []),
    ...(report.result.battery === undefined ? [] : [`bateria: ${report.result.battery}%`]),
    ...report.services.map(({uuid, characteristics}) => `serviço ${uuid}: ${characteristics.map(item => `${item.uuid}(${item.properties})`).join(' ')}`),
    ...Object.entries(report.result.history || {}).filter(([, {packets}]) => packets !== undefined).map(countLine),
    ...(report.totalFrames ? [`quadros: ${report.totalFrames}`] : []),
    ...sharedFrames(report.frames).map(frame => `${frame.n || '-'} ${frame.direction} ${frame.characteristic} ${shown(frame)}`),
    ...report.notes.slice(0, 10),
  ].join('\n');
