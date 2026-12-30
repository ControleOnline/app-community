// Labels for the On Act home; translations come from the back-end, pt-BR fallbacks keep raw keys off screen.
export const ACT_I18N = {
  greeting: {type: 'label', key: 'act_greeting', fallback: 'Olá'},
  subtitle: {type: 'message', key: 'act_home_subtitle', fallback: 'Sua saúde hoje'},
  weight: {type: 'label', key: 'act_weight', fallback: 'Peso'},
  weightGoal: {type: 'label', key: 'act_weight_goal', fallback: 'Meta'},
  toGoal: {type: 'label', key: 'act_to_goal', fallback: 'para a meta'},
  sinceLast: {type: 'label', key: 'act_since_last', fallback: 'desde a última pesagem'},
  steps: {type: 'label', key: 'act_steps', fallback: 'Passos'},
  calories: {type: 'label', key: 'act_calories', fallback: 'Calorias'},
  activeCalories: {type: 'label', key: 'act_active_calories', fallback: 'ativas'},
  sleep: {type: 'label', key: 'act_sleep', fallback: 'Sono'},
  heartRate: {type: 'label', key: 'act_heart_rate', fallback: 'Batimentos em repouso'},
  bodyComposition: {type: 'label', key: 'act_body_composition', fallback: 'Composição corporal'},
  bodyFat: {type: 'label', key: 'act_body_fat', fallback: 'gordura'},
  goals: {type: 'label', key: 'act_goals', fallback: 'Objetivos'},
  of: {type: 'label', key: 'act_of', fallback: 'de'},
  appointments: {type: 'label', key: 'act_appointments', fallback: 'Próximos agendamentos'},
  noAppointments: {type: 'message', key: 'act_no_appointments', fallback: 'Nenhum agendamento.'},
  devices: {type: 'label', key: 'act_devices', fallback: 'Dispositivos'},
  readScale: {type: 'action', key: 'act_read_scale', fallback: 'Ler balança'},
  syncWatch: {type: 'action', key: 'act_sync_watch', fallback: 'Sincronizar relógio'},
  lastSync: {type: 'label', key: 'act_last_sync', fallback: 'Última sincronização'},
  actionPending: {
    type: 'message',
    key: 'act_action_pending',
    fallback: 'Em breve: a leitura será feita pelo seu celular.',
  },
  premium: {type: 'label', key: 'act_premium', fallback: 'Premium'},
  premiumHint: {type: 'message', key: 'act_premium_hint', fallback: 'Disponível no plano pago.'},
  hoursShort: {type: 'label', key: 'act_hours_short', fallback: 'h'},
  minutesShort: {type: 'label', key: 'act_minutes_short', fallback: 'min'},
  bpm: {type: 'label', key: 'act_bpm', fallback: 'bpm'},
};

export const tAct = entry => {
  if (!entry) return '';
  const translated = global.t?.t?.('act', entry.type, entry.key);
  return translated && translated !== entry.key ? translated : entry.fallback;
};
