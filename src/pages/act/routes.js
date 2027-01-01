import ActServicesSearchPage from './ActServicesSearchPage';
import ActPersonalMedicalPage from './ActPersonalMedicalPage';
import ActProfilePage from './ActProfilePage';
import ActScalePage from './ActScalePage';
import ActWatchPage from './ActWatchPage';
import ActGoalsPage from './ActGoalsPage';
import ActDevicesPage from './ActDevicesPage';
import ActHistoryPage from './ActHistoryPage';
import ActAgendaImportPage from './ActAgendaImportPage';
import ActAgendaPage from './ActAgendaPage';
import ActEvaluationPage from './ActEvaluationPage';
import ActEvaluationsPage from './ActEvaluationsPage';
import ActPlanPage from './ActPlanPage';
import ActImportPage from './ActImportPage';
import {ACT_I18N, tAct} from '../../components/act/i18n';

const page = (name, component, title, headerBackVisible) => ({
  name,
  component,
  options: {headerShown: true, headerBackVisible, title: () => tAct(title)},
});

export const actRoutes = [
  page('ActServicesSearchPage', ActServicesSearchPage, ACT_I18N.tabServices, false),
  page('ActPersonalMedicalPage', ActPersonalMedicalPage, ACT_I18N.tabPersonal, false),
  page('ProfilePage', ActProfilePage, ACT_I18N.tabProfile, false),
  page('ActScalePage', ActScalePage, ACT_I18N.scaleTitle, true),
  page('ActWatchPage', ActWatchPage, ACT_I18N.watchTitle, true),
  page('ActGoalsPage', ActGoalsPage, ACT_I18N.goalsTitle, true),
  page('ActDevicesPage', ActDevicesPage, ACT_I18N.myDevices, true),
  page('ActHistoryPage', ActHistoryPage, ACT_I18N.myCharts, true),
  page('ActImportPage', ActImportPage, ACT_I18N.importTitle, true),
  page('ActEvaluationsPage', ActEvaluationsPage, ACT_I18N.evaluationsTitle, true),
  page('ActEvaluationPage', ActEvaluationPage, ACT_I18N.evaluationTitle, true),
  page('ActAgendaPage', ActAgendaPage, ACT_I18N.agendaTitle, true),
  page('ActAgendaImportPage', ActAgendaImportPage, ACT_I18N.agendaImport, true),
  page('ActPlanPage', ActPlanPage, ACT_I18N.plansTitle, true),
];
