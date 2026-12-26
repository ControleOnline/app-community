import React from 'react';
import HomePage from '@controleonline/ui-manager/src/react/pages/home/index';
import {app_type} from '@appType';
import ManagerAdminHome from '../components/manager-preview/ManagerAdminHome';
import ManagerOverview from '../components/manager-preview/ManagerOverview';
import ManagerStartup from '../components/manager-preview/ManagerStartup';
import {managerPreviewEnabled} from '../components/manager-preview/model';
import {useStore} from '@store';
import useDashboardWidgetSync from '../components/dashboard-widget/useDashboardWidgetSync';

export default function OnGestorHome(props) {
  const {isLogged} = useStore('auth').getters;
  useDashboardWidgetSync(props.navigation);
  if (managerPreviewEnabled) return isLogged ? (app_type === 'ADMIN' ? <ManagerAdminHome {...props} /> : <ManagerOverview {...props} />) : <ManagerStartup />;
  return <HomePage {...props} appearance="soft" />;
}
