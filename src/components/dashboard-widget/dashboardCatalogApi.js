// Reads the single dashboard catalog and the batch values (api-platform-report, app-community#2253).
import {api} from '@controleonline/ui-common/src/api';
import {memberOf, indexValues, summaryParams, deviceTimezone} from './dashboardWidgetModel';

export async function fetchDashboardCards({widgetOnly = false} = {}) {
  const response = await api.fetch('report/dashboard/cards', {params: widgetOnly ? {widget: 1} : {}});
  return memberOf(response);
}

export async function fetchDashboardValues({companyId, period, cardIds}) {
  if (!companyId || !cardIds?.length) return {values: {}, summary: {}};
  const response = await api.fetch('report/dashboard/summary', {
    params: summaryParams({companyId, period, cardIds, timezone: deviceTimezone()}),
  });
  return {values: indexValues(response), summary: response?.summary || response?.['hydra:summary'] || {}};
}
