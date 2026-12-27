/*
 * pt-BR copy of the update notice and the minimum-version block, exactly as in the accepted Design/UX
 * prototype of app-community#2258 (item 4). Same path as the PWA notices (ui-common pwaTexts,
 * app-community#2107): the pt-BR text is the translation key (store "notifications", type
 * "message"), so the copy is right even before the translations load or with no catalog row.
 * Placeholders {available}/{current}/{percent} are filled after the translation.
 */
const {translateText} = require('@controleonline/ui-common/src/react/utils/pwaTexts');

const APP_UPDATE_TEXTS = {
  notice_title: 'Nova versão {available} disponível.',
  notice_title_generic: 'Nova versão disponível.',
  notice_current: 'Você está na {current}.',
  update: 'Atualizar',
  later: 'Depois',
  downloading_title: 'Baixando a atualização… {percent}%',
  downloading_message: 'Pode continuar usando o app.',
  ready_title: 'Atualização pronta.',
  restart: 'Reiniciar',
  error_title: 'Não foi possível atualizar.',
  error_message: 'Confira a internet e tente de novo.',
  try_again: 'Tentar de novo',
  open_play_store: 'Abrir na Play Store',
  reload_page: 'Recarregar a página',
  success: 'App atualizado para a versão {available}.',
  blocked_title: 'Atualize o app para continuar',
  blocked_message: 'Esta versão não funciona mais com o sistema. A atualização leva cerca de 1 minuto.',
  blocked_current: 'Neste aparelho',
  blocked_available: 'Disponível',
  update_now: 'Atualizar agora',
  updating: 'Atualizando…',
  support: 'Falar com o suporte',
  help_title: 'Como atualizar',
  help_button: 'Como atualizar',
  help_store_1: 'Toque em {action}.',
  help_store_2: 'Se a versão nova não aparecer, confira se a conta Google deste aparelho está na lista de testadores do app.',
  help_store_3: 'Ainda sem atualização? Fale com o suporte e informe o nome do aparelho.',
  help_web_1: 'Toque em {action}.',
  help_web_2: 'A página recarrega com a versão nova.',
  help_web_3: 'Ainda na versão antiga? Feche todas as abas do app e abra de novo.',
  close: 'Fechar',
};

/** Translated text with its {placeholders} filled. */
const appUpdateText = (key, values = {}) => {
  const text = translateText(APP_UPDATE_TEXTS[key] || '');
  return Object.keys(values).reduce(
    (result, name) => result.split(`{${name}}`).join(String(values[name] ?? '')),
    text,
  );
};

module.exports = {APP_UPDATE_TEXTS, appUpdateText};
