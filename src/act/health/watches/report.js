// What the watch offered and answered, so that support can learn its protocol. It goes to the
// person's own account; the text to share carries no Bluetooth address.
const MAX_FRAMES = 200;
const MAX_ALIKE = 12; // a history has hundreds of equal frames: some are enough to learn it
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
  let found = [];
  return {
    services: services => {
      found = services.map(({uuid, characteristics}) => ({
        uuid: short(uuid),
        characteristics: characteristics.map(item => ({uuid: short(item.uuid), properties: item.properties})),
      }));
    },
    frame: (direction, characteristic, hex) => {
      const kind = `${direction} ${short(characteristic)} ${String(hex).slice(0, 2)}`;
      alike[kind] = (alike[kind] || 0) + 1;
      if (alike[kind] <= MAX_ALIKE && frames.length < MAX_FRAMES) frames.push({ms: Date.now() - started, direction, characteristic: short(characteristic), hex: hide(hex)});
    },
    note: text => notes.length < MAX_FRAMES && notes.push(hide(text)),
    build: ({state, reason, recognized, time, version, battery, info, settings, history}, at) => {
      const report = {
        at: at.toISOString(),
        utcOffsetMinutes: -at.getTimezoneOffset(),
        result: {state, reason, recognized, time, version, battery, info, settings, history},
        framesByKind: alike,
        services: found,
        frames,
        notes,
      };
      while (report.frames.length && JSON.stringify(report).length > MAX_BYTES) report.frames = report.frames.slice(0, -10);
      return report;
    },
  };
};

// Steps, heart rate, oxygen and sleep are the person's own: the shared text only says they came.
const HEALTH = /^(b2|f7|34|31|32)/i;
const shown = ({direction, hex}) => (direction === 'in' && HEALTH.test(hex) && hex.length > 12 ? `${hex.slice(0, 2)}… (${hex.length / 2} bytes)` : hex);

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
    ...report.frames.slice(0, 30).map(frame => `${frame.direction} ${frame.characteristic} ${shown(frame)}`),
    ...report.notes.slice(0, 10),
  ].join('\n');
