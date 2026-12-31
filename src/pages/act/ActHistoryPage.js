import React, {useEffect, useState} from 'react';
import {ActivityIndicator, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import ActLineChart from '../../components/act/ActLineChart';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {formatDateTime} from '../../components/act/actFormat';
import {MEASURES, formatMeasure} from '../../components/act/measures';
import {fetchMetrics} from '../../act/health/healthApi';
import {DEFAULT_PERIOD, PERIODS, periodStart, toSeries} from '../../act/health/history';

const PERIOD_LABELS = {
  '7d': ACT_I18N.period7d,
  '30d': ACT_I18N.period30d,
  '90d': ACT_I18N.period90d,
  '1y': ACT_I18N.period1y,
  all: ACT_I18N.periodAll,
};
const LIST_SIZE = 20;

function Chips({options, selected, onSelect}) {
  const {colors, styles} = useActTheme();
  return (
    <View style={[styles.row, {gap: 8}]}>
      {options.map(({id, label}) => (
        <TouchableOpacity
          key={id}
          onPress={() => onSelect(id)}
          accessibilityRole="button"
          accessibilityState={{selected: id === selected}}
          style={[styles.badge, {paddingVertical: 8, backgroundColor: id === selected ? colors.primary : colors.badgeBackground}]}>
          <Text style={[styles.badgeText, id === selected ? null : {color: colors.textPrimary}]}>{tAct(label)}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function ActHistoryPage({route}) {
  const {colors, styles} = useActTheme();
  const [type, setType] = useState(route?.params?.type || 'weight');
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const [state, setState] = useState({series: null, failed: false});
  const measure = MEASURES.find(item => item.type === type) || MEASURES[0];

  useEffect(() => {
    let active = true;
    setState({series: null, failed: false});
    fetchMetrics({type: measure.type, after: periodStart(period)})
      .then(rows => active && setState({series: toSeries(rows), failed: false}))
      .catch(() => active && setState({series: null, failed: true}));
    return () => {
      active = false;
    };
  }, [measure.type, period]);

  const {series, failed} = state;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Chips options={MEASURES.map(item => ({id: item.type, label: item.label}))} selected={measure.type} onSelect={setType} />
      <Chips options={PERIODS.map(({id}) => ({id, label: PERIOD_LABELS[id]}))} selected={period} onSelect={setPeriod} />

      <View style={[styles.card, styles.wide]}>
        <Text style={styles.sectionTitle}>{tAct(measure.label)}</Text>
        {failed ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.historyFailed)}</Text> : null}
        {!series && !failed ? <ActivityIndicator color={colors.primary} /> : null}
        {series?.length === 0 ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.historyEmpty)}</Text> : null}
        {series?.length ? <ActLineChart series={series} measure={measure} /> : null}
        {series
          ?.slice(-LIST_SIZE)
          .reverse()
          .map(({at, value}) => (
            <View key={at} style={[styles.listItem, {justifyContent: 'space-between'}]}>
              <Text style={styles.listMeta}>{formatDateTime(at)}</Text>
              <Text style={styles.listTitle}>{formatMeasure(measure, value)}</Text>
            </View>
          ))}
      </View>
    </ScrollView>
  );
}
