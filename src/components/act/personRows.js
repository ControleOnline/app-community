import {formatPhoneValue} from '@controleonline/ui-people/src/react/utils/profileFormUtils';
import {formatDate} from './actFormat';
import {ACT_I18N} from './i18n';

const join = values => [...new Set(values.filter(Boolean))].join('\n');

/** Rows of "Minhas informações"; an unknown value stays empty and is shown as not informed. */
export const personRows = ({person, phones = [], emails = []}, fallbackName = '') => {
  const isPerson = String(person?.peopleType || 'F').toUpperCase() === 'F';
  return [
    {icon: 'account-outline', label: ACT_I18N.name, value: join([[person?.name, person?.alias].find(Boolean) || fallbackName])},
    {icon: 'phone-outline', label: ACT_I18N.phone, value: join(phones.map(phone => formatPhoneValue(`${phone.ddd || ''}${phone.phone || ''}`)))},
    {icon: 'email-outline', label: ACT_I18N.email, value: join(emails.map(({email}) => email))},
    {icon: 'cake-variant-outline', label: ACT_I18N.birth, value: isPerson && person?.foundationDate ? formatDate(person.foundationDate) : ''},
  ];
};
