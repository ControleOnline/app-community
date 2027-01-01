import {ACT_I18N, tAct} from './i18n';

const REASONS = {date: ACT_I18N.rejectDate, time: ACT_I18N.rejectTime, weight: ACT_I18N.rejectWeight, future: ACT_I18N.rejectFuture, long: ACT_I18N.rejectLong};
const LINES_SHOWN = 10;

/** "data inválida: linhas 7 e 12" for each reason. */
export const rejectedTexts = rejected => {
  const byReason = new Map();
  rejected.forEach(({line, reason}) => byReason.set(reason, [...(byReason.get(reason) || []), line]));
  return [...byReason].map(([reason, lines]) => {
    const shown = lines.slice(0, LINES_SHOWN).join(', ');
    return `${tAct(REASONS[reason])}: ${tAct(lines.length === 1 ? ACT_I18N.lineOne : ACT_I18N.lineMany)} ${shown}${lines.length > LINES_SHOWN ? '…' : ''}`;
  });
};
