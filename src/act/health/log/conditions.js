// How a tape measure was taken. The API has no field for it, so it is a line in the notes of the record,
// readable by the person and by the app. An arm flexed and an arm relaxed are never compared.
export const CONDITIONS = ['relaxado', 'contraído'];
export const CONDITION_LABELS = {biceps: 'Bíceps', thigh: 'Coxa'};

const LINE = new RegExp(`^(${Object.values(CONDITION_LABELS).join('|')}): medido (${CONDITIONS.join('|')})$`, 'gm');

export const conditionLine = (type, condition) => `${CONDITION_LABELS[type]}: medido ${condition}`;

/** "Bíceps: medido contraído" in the notes -> {biceps: 'contraído'} */
export const conditionsIn = notes => {
  const types = Object.keys(CONDITION_LABELS);
  return Object.fromEntries([...String(notes || '').matchAll(LINE)].map(([, label, condition]) => [types.find(type => CONDITION_LABELS[type] === label), condition]));
};

/** Conditions of the measures that came from records of the log: row of the API -> condition or null. */
export const conditionReader = entries => {
  const byRow = new Map(entries.map(({id, notes}) => [`log:${id}`, conditionsIn(notes)]));
  return ({type, externalId}) => byRow.get(externalId)?.[type] || null;
};
