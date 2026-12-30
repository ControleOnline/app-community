import {ACT_I18N, tAct} from './i18n';

export const formatNumber = (value, digits = 0) =>
  Number(value || 0).toLocaleString('pt-BR', {minimumFractionDigits: digits, maximumFractionDigits: digits});

export const progressOf = (value, goal) => (goal > 0 ? Math.max(0, Math.min(1, value / goal)) : 0);

export const formatSleep = minutes =>
  `${Math.floor(minutes / 60)}${tAct(ACT_I18N.hoursShort)} ${minutes % 60}${tAct(ACT_I18N.minutesShort)}`;

export const formatDateTime = iso =>
  new Date(iso).toLocaleString('pt-BR', {weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'});

export const formatTime = iso => new Date(iso).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
