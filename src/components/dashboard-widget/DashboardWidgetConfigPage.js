/*
 * Configuration of one Android home-screen widget (app-community#2253).
 * Options come only from the dashboard catalog served by the API (`/report/dashboard/cards?widget=1`),
 * filtered by the user's menu like the home cards. The choice is saved for this appWidgetId only,
 * so two widgets can show different information; opening it again reconfigures the same widget.
 */
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useStore} from '@store';
import {fetchDashboardCards, fetchDashboardValues} from './dashboardCatalogApi';
import {MAX_WIDGET_CARDS, buildWidgetConfig, formatValue, parseWidgetConfig, widgetCards} from './dashboardWidgetModel';
import {cancelWidgetConfig, dashboardWidgetSupported, getWidgetConfig, saveWidgetConfig} from './dashboardWidgetNative';

const FALLBACK_ACCENT = '#0EA5E9';

const label = (t, path, fallback) => {
  if (!path.length || path.some(part => !part)) return fallback;
  const value = t?.(...path);
  return typeof value === 'string' && value.trim() ? value : fallback;
};

export default function DashboardWidgetConfigPage({navigation, route}) {
  const appWidgetId = Number(route?.params?.appWidgetId || 0);
  const t = global.t?.t;
  const {currentCompany, companies: availableCompanies} = useStore('people').getters;
  const {colors, menus} = useStore('theme').getters;
  const accent = /^#[0-9a-f]{6}$/i.test(String(colors?.primary || '')) ? colors.primary : FALLBACK_ACCENT;
  const companies = Array.isArray(availableCompanies) ? availableCompanies : [];
  const routeNames = navigation?.getState?.()?.routeNames || [];

  const periods = useMemo(() => [
    {id: 'today', label: label(t, ['configs', 'period', 'today'], 'Hoje')},
    {id: 'week', label: label(t, ['configs', 'period', 'last_7_days'], 'Últimos 7 dias')},
    {id: 'all', label: label(t, ['configs', 'period', 'all_time'], 'Todo o período')},
  ], [t]);

  const [catalog, setCatalog] = useState(null);
  const [loadError, setLoadError] = useState('');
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
    setLoadError('');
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
      .catch(() => current && setLoadError('Não foi possível carregar as informações do painel.'));
    return () => {
      current = false;
    };
  }, [appWidgetId, attempt]);

  const options = useMemo(() => widgetCards(catalog || [], routeNames), [catalog, routeNames, menus]);
  const optionIds = useMemo(() => new Set(options.map(card => card.id)), [options]);
  const chosen = selected.filter(id => optionIds.has(id));
  const fixedCompany = companies.find(company => Number(company.id) === Number(fixedCompanyId));
  const previewCompanyId = companyMode === 'fixed' ? fixedCompany?.id : currentCompany?.id;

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
        accentColor: accent,
      });
      setSaving(true);
      await saveWidgetConfig(appWidgetId, config);
      close();
    } catch (error) {
      setSaveError(error?.message || 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  }, [options, chosen, period, companyMode, fixedCompany, periods, accent, appWidgetId, close]);

  const cancel = useCallback(() => {
    if (appWidgetId) cancelWidgetConfig(appWidgetId);
    close();
  }, [appWidgetId, close]);

  if (!dashboardWidgetSupported || !appWidgetId) {
    return <View style={s.page}><View style={s.card}>
      <Text style={s.title}>Widget do painel</Text>
      <Text style={s.help}>Para usar, toque e segure na tela inicial do Android, escolha Widgets e arraste o widget deste app. A configuração abre sozinha.</Text>
    </View></View>;
  }

  return <ScrollView style={s.scroll} contentContainerStyle={s.page}>
    <Text accessibilityRole="header" style={s.title}>Widget do painel</Text>
    <Text style={s.help}>Escolha o que este widget mostra. As opções são as mesmas informações do painel inicial.</Text>

    {loadError ? <View style={s.card}>
      <Text style={s.error}>{loadError}</Text>
      <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={[s.secondary, {borderColor: accent}]}>
        <Text style={[s.secondaryText, {color: accent}]}>Tentar de novo</Text>
      </Pressable>
    </View> : catalog === null ? <View style={s.card}><ActivityIndicator color={accent} /></View> : <>
      <View style={s.card}>
        <Text style={s.section}>Informações</Text>
        <Text style={s.hint}>{`Até ${MAX_WIDGET_CARDS}. A ordem do toque é a ordem no widget.`}</Text>
        {options.length ? options.map(card => {
          const position = chosen.indexOf(card.id);
          const checked = position >= 0;
          return <Pressable key={card.id} accessibilityRole="checkbox" accessibilityState={{checked}}
            accessibilityLabel={card.title} onPress={() => toggle(card.id)}
            style={[s.option, checked && {borderColor: accent, backgroundColor: `${accent}14`}]}>
            <View style={[s.badge, {borderColor: checked ? accent : '#CBD5E1', backgroundColor: checked ? accent : 'transparent'}]}>
              <Text style={s.badgeText}>{checked ? String(position + 1) : ''}</Text>
            </View>
            <View style={s.optionText}>
              <Text style={s.optionTitle}>{label(t, card.titleKey ? [card.titleKey.store, card.titleKey.type, card.titleKey.key] : [], card.title)}</Text>
              <Text style={s.hint}>{[card.description, card.periods?.length ? '' : 'total atual'].filter(Boolean).join(' · ')}</Text>
            </View>
            {checked && <Text style={s.value}>{formatValue(preview[card.id]?.value, card.format)}</Text>}
          </Pressable>;
        }) : <Text style={s.help}>Seu perfil não tem acesso a nenhuma informação do painel.</Text>}
      </View>

      <View style={s.card}>
        <Text style={s.section}>Período</Text>
        <View accessibilityRole="radiogroup" style={s.row}>
          {periods.map(option => <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{checked: period === option.id}}
            onPress={() => setPeriod(option.id)} style={[s.chip, period === option.id && {backgroundColor: accent, borderColor: accent}]}>
            <Text style={[s.chipText, period === option.id && s.chipTextActive]}>{option.label}</Text>
          </Pressable>)}
        </View>
        {options.some(card => chosen.includes(card.id) && !card.periods?.length) &&
          <Text style={s.hint}>Informações marcadas como “total atual” não dependem do período.</Text>}
      </View>

      <View style={s.card}>
        <Text style={s.section}>Empresa</Text>
        <Pressable accessibilityRole="radio" accessibilityState={{checked: companyMode === 'current'}} onPress={() => setCompanyMode('current')}
          style={[s.option, companyMode === 'current' && {borderColor: accent}]}>
          <View style={[s.dot, {borderColor: accent}]}>{companyMode === 'current' && <View style={[s.dotFill, {backgroundColor: accent}]} />}</View>
          <View style={s.optionText}>
            <Text style={s.optionTitle}>Acompanhar a empresa escolhida no app</Text>
            <Text style={s.hint}>{currentCompany?.alias || currentCompany?.name || ''}</Text>
          </View>
        </Pressable>
        {companies.length > 1 && companies.map(company => {
          const checked = companyMode === 'fixed' && Number(fixedCompanyId) === Number(company.id);
          return <Pressable key={company.id} accessibilityRole="radio" accessibilityState={{checked}}
            onPress={() => { setCompanyMode('fixed'); setFixedCompanyId(company.id); }}
            style={[s.option, checked && {borderColor: accent}]}>
            <View style={[s.dot, {borderColor: accent}]}>{checked && <View style={[s.dotFill, {backgroundColor: accent}]} />}</View>
            <Text style={[s.optionTitle, s.optionText]}>{company.alias || company.name}</Text>
          </Pressable>;
        })}
      </View>

      {saveError ? <Text style={s.error}>{saveError}</Text> : null}
      <View style={s.actions}>
        <Pressable accessibilityRole="button" onPress={cancel} style={[s.secondary, {borderColor: '#CBD5E1'}]}>
          <Text style={s.secondaryText}>Cancelar</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={saving || !chosen.length} onPress={save}
          style={[s.primary, {backgroundColor: accent, opacity: saving || !chosen.length ? 0.5 : 1}]}>
          <Text style={s.primaryText}>{saving ? 'Salvando…' : 'Salvar widget'}</Text>
        </Pressable>
      </View>
    </>}
  </ScrollView>;
}

const s = StyleSheet.create({
  scroll: {flex: 1, backgroundColor: '#F8FAFC'},
  page: {padding: 16, paddingBottom: 32, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center'},
  title: {fontSize: 22, fontWeight: '700', color: '#0F172A'},
  help: {fontSize: 13, lineHeight: 19, color: '#475569'},
  card: {backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', padding: 16, gap: 10},
  section: {fontSize: 15, fontWeight: '700', color: '#0F172A'},
  hint: {fontSize: 12, lineHeight: 17, color: '#64748B'},
  option: {flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0'},
  optionText: {flex: 1, gap: 2},
  optionTitle: {fontSize: 14, fontWeight: '600', color: '#0F172A'},
  value: {fontSize: 14, fontWeight: '700', color: '#0F172A'},
  badge: {width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  badgeText: {color: '#FFFFFF', fontSize: 12, fontWeight: '700'},
  dot: {width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  dotFill: {width: 10, height: 10, borderRadius: 5},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: '#CBD5E1', justifyContent: 'center'},
  chipText: {fontSize: 13, fontWeight: '600', color: '#334155'},
  chipTextActive: {color: '#FFFFFF'},
  actions: {flexDirection: 'row', gap: 12, justifyContent: 'flex-end'},
  primary: {minHeight: 48, paddingHorizontal: 20, borderRadius: 12, justifyContent: 'center'},
  primaryText: {color: '#FFFFFF', fontSize: 15, fontWeight: '700'},
  secondary: {minHeight: 48, paddingHorizontal: 20, borderRadius: 12, borderWidth: 1, justifyContent: 'center'},
  secondaryText: {fontSize: 15, fontWeight: '600', color: '#334155'},
  error: {fontSize: 13, color: '#B91C1C'},
});
