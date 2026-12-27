/*
 * Configuration of one Android home-screen widget (app-community#2253).
 * Options come only from the dashboard catalog served by the API (`/report/dashboard/cards?widget=1`),
 * filtered by the user's menu like the home cards. The choice is saved for this appWidgetId only,
 * so two widgets can show different information; opening it again reconfigures the same widget.
 * Texts go through the translator (dashboardWidgetTexts) and colors come from the company theme
 * (dashboardWidgetPalette); nothing here is a fixed text or color.
 */
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useStore} from '@store';
import {fetchDashboardCards, fetchDashboardValues} from './dashboardCatalogApi';
import {MAX_WIDGET_CARDS, buildWidgetConfig, formatValue, parseWidgetConfig, widgetCards} from './dashboardWidgetModel';
import {cancelWidgetConfig, dashboardWidgetSupported, getWidgetConfig, saveWidgetConfig} from './dashboardWidgetNative';
import {widgetText} from './dashboardWidgetTexts';
import {nativeAccent, widgetPalette} from './dashboardWidgetPalette';

// Catalog texts carry their own translation key ({store, type, key}); the API text is the fallback.
const catalogText = (t, translationKey, fallback) => {
  const {store, type, key} = translationKey || {};
  const value = store && type && key ? t?.(store, type, key) : '';
  return typeof value === 'string' && value.trim() ? value : fallback || '';
};

const saveErrorText = error => {
  if (error?.code === 'pick_card' || error?.code === 'pick_company') return widgetText(error.code);
  if (error?.code === 'DASHBOARD_WIDGET_NOT_FOUND') return widgetText('widget_gone');
  return widgetText('save_error');
};

export default function DashboardWidgetConfigPage({navigation, route}) {
  const appWidgetId = Number(route?.params?.appWidgetId || 0);
  const {currentCompany, companies: availableCompanies} = useStore('people').getters;
  const {colors, menus} = useStore('theme').getters;
  // Re-render when translations arrive: global.t mutates outside React.
  const translateGetters = useStore('translate')?.getters || {};
  const t = useMemo(() => global.t?.t, [translateGetters.messages, translateGetters.pendingMessages]);
  const c = useMemo(() => widgetPalette(colors), [colors]);
  const companies = Array.isArray(availableCompanies) ? availableCompanies : [];
  const routeNames = navigation?.getState?.()?.routeNames || [];

  const periods = useMemo(() => [
    {id: 'today', label: catalogText(t, {store: 'configs', type: 'period', key: 'today'}, widgetText('period_today'))},
    {id: 'week', label: catalogText(t, {store: 'configs', type: 'period', key: 'last_7_days'}, widgetText('period_week'))},
    {id: 'all', label: catalogText(t, {store: 'configs', type: 'period', key: 'all_time'}, widgetText('period_all'))},
  ], [t]);

  const [catalog, setCatalog] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState([]);
  const [period, setPeriod] = useState('today');
  const [companyMode, setCompanyMode] = useState('current');
  const [fixedCompanyId, setFixedCompanyId] = useState(null);
  const [preview, setPreview] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Catalog + the configuration this widget already has (reconfiguration keeps the previous choice).
  useEffect(() => {
    let current = true;
    setLoadError(false);
    Promise.all([fetchDashboardCards({widgetOnly: true}), appWidgetId ? getWidgetConfig(appWidgetId) : null])
      .then(([cards, saved]) => {
        if (!current) return;
        setCatalog(cards);
        const previous = parseWidgetConfig(saved);
        if (previous) {
          setSelected(previous.cards.map(card => card.id));
          setPeriod(previous.period || 'today');
          setCompanyMode(previous.companyMode === 'fixed' ? 'fixed' : 'current');
          setFixedCompanyId(previous.companyId || null);
        }
      })
      .catch(() => current && setLoadError(true));
    return () => {
      current = false;
    };
  }, [appWidgetId, attempt]);

  const options = useMemo(() => widgetCards(catalog || [], routeNames), [catalog, routeNames, menus]);
  const optionIds = useMemo(() => new Set(options.map(card => card.id)), [options]);
  const chosen = selected.filter(id => optionIds.has(id));
  const fixedCompany = companies.find(company => Number(company.id) === Number(fixedCompanyId));
  const previewCompanyId = companyMode === 'fixed' ? fixedCompany?.id : currentCompany?.id;
  const cardTitle = useCallback(card => catalogText(t, card.titleKey, card.title), [t]);

  // Live preview with the same values the dashboard shows for this company and period.
  useEffect(() => {
    let current = true;
    if (!previewCompanyId || !chosen.length) {
      setPreview({});
      return undefined;
    }
    fetchDashboardValues({companyId: previewCompanyId, period, cardIds: chosen})
      .then(({values}) => current && setPreview(values))
      .catch(() => current && setPreview({}));
    return () => {
      current = false;
    };
  }, [previewCompanyId, period, chosen.join(',')]);

  const toggle = useCallback(id => {
    setSaveError('');
    setSelected(previous => {
      if (previous.includes(id)) return previous.filter(item => item !== id);
      if (previous.filter(item => optionIds.has(item)).length >= MAX_WIDGET_CARDS) return previous;
      return [...previous.filter(item => optionIds.has(item)), id];
    });
  }, [optionIds]);

  const close = useCallback(() => {
    if (navigation?.canGoBack?.()) navigation.goBack();
    else navigation?.navigate?.('HomePage');
  }, [navigation]);

  const save = useCallback(async () => {
    setSaveError('');
    try {
      const config = buildWidgetConfig({
        cards: options,
        selectedIds: chosen,
        period,
        companyMode,
        company: fixedCompany,
        periodLabel: periods.find(option => option.id === period)?.label,
        accentColor: nativeAccent(colors),
        titleOf: cardTitle,
      });
      setSaving(true);
      await saveWidgetConfig(appWidgetId, config);
      close();
    } catch (error) {
      setSaveError(saveErrorText(error));
    } finally {
      setSaving(false);
    }
  }, [options, chosen, period, companyMode, fixedCompany, periods, colors, cardTitle, appWidgetId, close]);

  const cancel = useCallback(() => {
    if (appWidgetId) cancelWidgetConfig(appWidgetId);
    close();
  }, [appWidgetId, close]);

  const cardStyle = [s.card, {backgroundColor: c.card, borderColor: c.border}];
  const titleStyle = [s.title, {color: c.text}];
  const helpStyle = [s.help, {color: c.muted}];
  const hintStyle = [s.hint, {color: c.muted}];
  const sectionStyle = [s.section, {color: c.text}];
  const optionStyle = checked => [s.option, {borderColor: checked ? c.accent : c.border, backgroundColor: checked ? c.selected : c.card}];
  const radio = checked => <View style={[s.dot, {borderColor: c.accent}]}>{checked && <View style={[s.dotFill, {backgroundColor: c.accent}]} />}</View>;

  if (!dashboardWidgetSupported || !appWidgetId) {
    return <View style={[s.page, {backgroundColor: c.page}]}><View style={cardStyle}>
      <Text accessibilityRole="header" style={titleStyle}>{widgetText('title')}</Text>
      <Text style={helpStyle}>{widgetText('web_help_add')}</Text>
      <Text style={helpStyle}>{widgetText('web_help_drag')}</Text>
    </View></View>;
  }

  return <ScrollView style={[s.scroll, {backgroundColor: c.page}]} contentContainerStyle={s.page}>
    <Text accessibilityRole="header" style={titleStyle}>{widgetText('title')}</Text>
    <Text style={helpStyle}>{`${widgetText('intro')} ${widgetText('intro_source')}`}</Text>

    {loadError ? <View style={cardStyle}>
      <Text style={[s.error, {color: c.danger}]}>{widgetText('load_error')}</Text>
      <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={[s.secondary, {borderColor: c.accent}]}>
        <Text style={[s.secondaryText, {color: c.accent}]}>{widgetText('retry')}</Text>
      </Pressable>
    </View> : catalog === null ? <View style={cardStyle}><ActivityIndicator color={c.accent} /></View> : <>
      <View style={cardStyle}>
        <Text style={sectionStyle}>{widgetText('section_cards')}</Text>
        <Text style={hintStyle}>{`${widgetText('cards_limit', {max: MAX_WIDGET_CARDS})} ${widgetText('cards_highlight')}`}</Text>
        {options.length ? options.map(card => {
          const position = chosen.indexOf(card.id);
          const checked = position >= 0;
          const description = catalogText(t, card.descriptionKey, card.description);
          return <Pressable key={card.id} accessibilityRole="checkbox" accessibilityState={{checked}}
            accessibilityLabel={cardTitle(card)} onPress={() => toggle(card.id)} style={optionStyle(checked)}>
            <View style={[s.badge, {borderColor: checked ? c.accent : c.control, backgroundColor: checked ? c.accent : undefined}]}>
              <Text style={[s.badgeText, {color: c.onAccent}]}>{checked ? String(position + 1) : ''}</Text>
            </View>
            <View style={s.optionText}>
              <Text style={[s.optionTitle, {color: c.text}]}>{cardTitle(card)}</Text>
              <Text style={hintStyle}>{[description, card.periods?.length ? '' : widgetText('current_total')].filter(Boolean).join(' · ')}</Text>
            </View>
            {checked && <Text style={[s.value, {color: c.text}]}>{formatValue(preview[card.id]?.value, card.format)}</Text>}
          </Pressable>;
        }) : <Text style={helpStyle}>{widgetText('no_cards')}</Text>}
      </View>

      <View style={cardStyle}>
        <Text style={sectionStyle}>{widgetText('section_period')}</Text>
        <View accessibilityRole="radiogroup" style={s.row}>
          {periods.map(option => {
            const active = period === option.id;
            return <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{checked: active}} onPress={() => setPeriod(option.id)}
              style={[s.chip, {borderColor: active ? c.accent : c.control, backgroundColor: active ? c.accent : undefined}]}>
              <Text style={[s.chipText, {color: active ? c.onAccent : c.text}]}>{option.label}</Text>
            </Pressable>;
          })}
        </View>
        {options.some(card => chosen.includes(card.id) && !card.periods?.length) && <Text style={hintStyle}>{widgetText('current_total_hint')}</Text>}
      </View>

      <View style={cardStyle}>
        <Text style={sectionStyle}>{widgetText('section_company')}</Text>
        <Pressable accessibilityRole="radio" accessibilityState={{checked: companyMode === 'current'}} onPress={() => setCompanyMode('current')}
          style={optionStyle(companyMode === 'current')}>
          {radio(companyMode === 'current')}
          <View style={s.optionText}>
            <Text style={[s.optionTitle, {color: c.text}]}>{widgetText('follow_company')}</Text>
            <Text style={hintStyle}>{currentCompany?.alias || currentCompany?.name || ''}</Text>
          </View>
        </Pressable>
        {companies.length > 1 && companies.map(company => {
          const checked = companyMode === 'fixed' && Number(fixedCompanyId) === Number(company.id);
          return <Pressable key={company.id} accessibilityRole="radio" accessibilityState={{checked}}
            onPress={() => { setCompanyMode('fixed'); setFixedCompanyId(company.id); }} style={optionStyle(checked)}>
            {radio(checked)}
            <Text style={[s.optionTitle, s.optionText, {color: c.text}]}>{company.alias || company.name}</Text>
          </Pressable>;
        })}
      </View>

      {saveError ? <Text style={[s.error, {color: c.danger}]}>{saveError}</Text> : null}
      <View style={s.actions}>
        <Pressable accessibilityRole="button" onPress={cancel} style={[s.secondary, {borderColor: c.control}]}>
          <Text style={[s.secondaryText, {color: c.text}]}>{widgetText('cancel')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={saving || !chosen.length} onPress={save}
          style={[s.primary, {backgroundColor: c.accent, opacity: saving || !chosen.length ? 0.5 : 1}]}>
          <Text style={[s.primaryText, {color: c.onAccent}]}>{widgetText(saving ? 'saving' : 'save')}</Text>
        </Pressable>
      </View>
    </>}
  </ScrollView>;
}

// Layout only; every color comes from the theme palette above.
const s = StyleSheet.create({
  scroll: {flex: 1},
  page: {padding: 16, paddingBottom: 32, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center'},
  title: {fontSize: 22, fontWeight: '700'},
  help: {fontSize: 13, lineHeight: 19},
  card: {borderRadius: 16, borderWidth: 1, padding: 16, gap: 10},
  section: {fontSize: 15, fontWeight: '700'},
  hint: {fontSize: 12, lineHeight: 17},
  option: {flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1},
  optionText: {flex: 1, gap: 2},
  optionTitle: {fontSize: 14, fontWeight: '600'},
  value: {fontSize: 14, fontWeight: '700'},
  badge: {width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  badgeText: {fontSize: 12, fontWeight: '700'},
  dot: {width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  dotFill: {width: 10, height: 10, borderRadius: 5},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, justifyContent: 'center'},
  chipText: {fontSize: 13, fontWeight: '600'},
  actions: {flexDirection: 'row', gap: 12, justifyContent: 'flex-end'},
  primary: {minHeight: 48, paddingHorizontal: 20, borderRadius: 12, justifyContent: 'center'},
  primaryText: {fontSize: 15, fontWeight: '700'},
  secondary: {minHeight: 48, paddingHorizontal: 20, borderRadius: 12, borderWidth: 1, justifyContent: 'center'},
  secondaryText: {fontSize: 15, fontWeight: '600'},
  error: {fontSize: 13},
});
