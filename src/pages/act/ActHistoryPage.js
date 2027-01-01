import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import ActButton from '../../components/act/ActButton';
import ActChips from '../../components/act/ActChips';
import ActLineChart from '../../components/act/ActLineChart';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct, tActWith} from '../../components/act/i18n';
import {formatDateTime, formatDay} from '../../components/act/actFormat';
import {chartTexts, emptyHint, originLabel} from '../../components/act/chartTexts';
import {MAIN_MEASURES, OTHER_MEASURES, chartMeasure, formatMeasure} from '../../components/act/measures';
import {readBodyProfile} from '../../act/health/bodyProfile';
import {loadChart} from '../../act/health/chartData';
import {fetchGoals} from '../../act/health/healthApi';
import {DEFAULT_PERIOD, PERIODS, trendOf} from '../../act/health/history';

const PERIOD_LABELS = {
  '7d': ACT_I18N.period7d,
  '30d': ACT_I18N.period30d,
  '90d': ACT_I18N.period90d,
  '1y': ACT_I18N.period1y,
  all: ACT_I18N.periodAll,
};
const LIST_SIZE = 20;
const options = measures => measures.map(({type, label}) => ({id: type, label: tAct(label)}));

function EmptyMeasure({measure, period, hasProfile, navigation, onSeeAll}) {
  const {styles} = useActTheme();
  const hint = emptyHint(measure, hasProfile);
  return (
    <View style={{gap: 12}}>
      <Text style={styles.listTitle}>{tAct(ACT_I18N.historyEmpty)}</Text>
      <Text style={styles.cardDetail}>{hint.text}</Text>
      <ActButton icon={hint.icon} label={tAct(hint.action)} onPress={() => navigation.navigate(hint.route)} />
      {period === 'all' ? null : <ActButton quiet icon="calendar-range" label={tAct(ACT_I18N.chartSeeAll)} onPress={onSeeAll} />}
    </View>
  );
}

function ChartNotes({measure, chart, trend}) {
  const {styles} = useActTheme();
  const {lines, cutAt} = chart;
  const current = lines[lines.length - 1].source;
  return (
    <>
      {lines.length > 1 ? (
        <Text style={styles.cardDetail}>{tActWith(measure.kind === 'tape' ? ACT_I18N.chartConditions : ACT_I18N.chartOrigins, {origin: tAct(originLabel(current))})}</Text>
      ) : null}
      {lines.some(({source}) => source === 'ble') ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.chartEstimate)}</Text> : null}
      {trend ? null : <Text style={styles.cardDetail}>{tAct(ACT_I18N.chartNoTrend)}</Text>}
      {cutAt ? <Text style={styles.cardDetail}>{tActWith(ACT_I18N.chartCut, {date: formatDay(cutAt)})}</Text> : null}
    </>
  );
}

export default function ActHistoryPage({route, navigation}) {
  const {colors, styles} = useActTheme();
  const [type, setType] = useState(route?.params?.type || 'weight');
  const [period, setPeriod] = useState(route?.params?.period || DEFAULT_PERIOD);
  const [state, setState] = useState({chart: null, failed: false});
  const [goals, setGoals] = useState(null);
  const [hasProfile, setHasProfile] = useState(false);
  const [visits, setVisits] = useState(0);
  const measure = chartMeasure(type);
  const [more, setMore] = useState(() => OTHER_MEASURES.includes(measure));

  useEffect(() => {
    if (route?.params?.type) setType(route.params.type);
    if (route?.params?.period) setPeriod(route.params.period);
  }, [route?.params]);

  // Coming back from the scale, the goals or an import shows what changed there.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setVisits(count => count + 1);
      fetchGoals().then(found => active && setGoals(found || {})).catch(() => {});
      readBodyProfile().then(profile => active && setHasProfile(Boolean(profile)));
      return () => {
        active = false;
      };
    }, []),
  );

  useEffect(() => {
    if (!visits) return undefined;
    let active = true;
    setState({chart: null, failed: false});
    loadChart(measure, period)
      .then(chart => active && setState({chart, failed: false}))
      .catch(() => active && setState({chart: null, failed: true}));
    return () => {
      active = false;
    };
  }, [measure, period, visits]);

  const {chart, failed} = state;
  const filled = Boolean(chart?.series.length);
  const trend = useMemo(() => (filled ? trendOf(chart.lines[chart.lines.length - 1].points) : null), [chart, filled]);
  const goal = measure.goal ? goals?.[measure.goal] || null : null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={[styles.card, styles.wide]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.sectionTitle, {flex: 1}]}>{tAct(measure.label)}</Text>
          <Text style={styles.listTitle}>{tAct(PERIOD_LABELS[period])}</Text>
        </View>
        {failed ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.historyFailed)}</Text> : null}
        {!chart && !failed ? <ActivityIndicator color={colors.primary} style={{height: 260}} /> : null}
        {chart && !filled ? (
          <EmptyMeasure measure={measure} period={period} hasProfile={hasProfile} navigation={navigation} onSeeAll={() => setPeriod('all')} />
        ) : null}
        {filled ? (
          <>
            {chartTexts(measure, chart, goal).map(text => <Text key={text} style={styles.cardDetail}>{text}</Text>)}
            <ActLineChart series={chart.series} lines={chart.lines} measure={measure} trend={trend} goal={goal} />
            <ChartNotes measure={measure} chart={chart} trend={trend} />
          </>
        ) : null}
        {measure.goal && goals && !goal ? (
          <TouchableOpacity onPress={() => navigation.navigate('ActGoalsPage')} accessibilityRole="button" hitSlop={12}>
            <Text style={styles.link}>{tAct(ACT_I18N.chartSetGoal)}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={{gap: 8}}>
        <Text style={styles.listMeta}>{tAct(ACT_I18N.chartPeriod)}</Text>
        <ActChips even options={PERIODS.map(({id}) => ({id, label: tAct(PERIOD_LABELS[id])}))} selected={period} onSelect={setPeriod} />
        <Text style={styles.listMeta}>{tAct(ACT_I18N.chartMeasure)}</Text>
        <ActChips options={options(more ? [...MAIN_MEASURES, ...OTHER_MEASURES] : MAIN_MEASURES)} selected={measure.type} onSelect={setType} />
        <ActButton quiet icon={more ? 'chevron-up' : 'chevron-down'} label={tAct(more ? ACT_I18N.fewerMeasures : ACT_I18N.moreMeasures)} onPress={() => setMore(!more)} />
      </View>

      {filled ? (
        <View style={[styles.card, styles.wide]}>
          <Text style={styles.sectionTitle}>{tAct(ACT_I18N.chartRecords)}</Text>
          {chart.series.slice(-LIST_SIZE).reverse().map(({at, value, source}, index) => (
            <View key={`${at}-${index}`} style={[styles.listItem, {justifyContent: 'space-between'}]}>
              <Text style={[styles.listMeta, {flex: 1}]}>
                {[measure.perDay ? formatDay(at) : formatDateTime(at), chart.lines.length > 1 && tAct(originLabel(source))].filter(Boolean).join(' · ')}
              </Text>
              <Text style={styles.listTitle}>{formatMeasure(measure, value)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {measure.kind === 'scale' ? (
        <View style={[styles.card, styles.wide]}>
          <Text style={styles.cardDetail}>{tAct(ACT_I18N.importOpenHint)}</Text>
          <ActButton quiet icon="history" label={tAct(ACT_I18N.importOpen)} onPress={() => navigation.navigate('ActImportPage')} />
        </View>
      ) : null}
    </ScrollView>
  );
}
