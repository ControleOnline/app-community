import {ACT_I18N, tAct, tActWith} from './i18n';

export const formatNumber = (value, digits = 0) =>
  Number(value || 0).toLocaleString('pt-BR', {minimumFractionDigits: digits, maximumFractionDigits: digits});

export const progressOf = (value, goal) => (goal > 0 ? Math.max(0, Math.min(1, value / goal)) : 0);

export const formatSleep = minutes =>
  `${Math.floor(minutes / 60)}${tAct(ACT_I18N.hoursShort)} ${minutes % 60}${tAct(ACT_I18N.minutesShort)}`;

/** The year only shows when it is not the current one. */
export const formatDateTime = iso => {
  const date = new Date(iso);
  const year = date.getFullYear() === new Date().getFullYear() ? {} : {year: 'numeric'};
  return date.toLocaleString('pt-BR', {weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', ...year});
};

/** Day of an instant on this phone. */
export const formatDay = at => new Date(at).toLocaleDateString('pt-BR');

export const formatDate = iso => new Date(iso).toLocaleDateString('pt-BR', {timeZone: 'UTC'});

export const weighings = count => (count === 1 ? tAct(ACT_I18N.weighingOne) : tActWith(ACT_I18N.weighingMany, {count: formatNumber(count)}));
