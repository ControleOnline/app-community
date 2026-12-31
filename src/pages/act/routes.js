import ActServicesSearchPage from './ActServicesSearchPage';
import ActPersonalMedicalPage from './ActPersonalMedicalPage';
import {ACT_I18N, tAct} from '../../components/act/i18n';

export const actRoutes = [
  {
    name: 'ActServicesSearchPage',
    component: ActServicesSearchPage,
    options: {headerShown: true, headerBackVisible: false, title: tAct(ACT_I18N.tabServices)},
  },
  {
    name: 'ActPersonalMedicalPage',
    component: ActPersonalMedicalPage,
    options: {headerShown: true, headerBackVisible: false, title: tAct(ACT_I18N.tabPersonal)},
  },
];
