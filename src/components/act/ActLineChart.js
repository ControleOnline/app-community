import React, {useEffect, useState} from 'react';
import {Pressable, Text, View} from 'react-native';
import Svg, {Circle, Line, Polyline, Rect} from 'react-native-svg';
import {useActTheme} from './actStyles';
import {formatDateTime, formatDay} from './actFormat';
import {ACT_I18N, tAct, tActWith} from './i18n';
import {formatMeasure} from './measures';
import {originLabel} from './chartTexts';
import {chartGeometry} from '../../act/health/history';

const HEIGHT = 200;
const MAX_DOTS = 60;
const MAX_BAR = 24;

function LegendItem({color, dashed, label}) {
  const {styles} = useActTheme();
  return (
    <View style={[styles.cardHeader, {gap: 6}]}>
      <Svg width={18} height={8}>
        <Line x1={0} x2={18} y1={4} y2={4} stroke={color} strokeWidth={3} strokeDasharray={dashed ? '4 3' : undefined} />
      </Svg>
      <Text style={styles.cardDetail}>{label}</Text>
    </View>
  );
}

/**
 * Bars for what adds up in a day, a line for the rest. `lines` is one per origin, the current one last;
 * the older ones stay grey. Trend and goal are drawn over them, each named in the legend.
 */
export default function ActLineChart({series, lines, measure, trend, goal}) {
  const {colors, styles} = useActTheme();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState(null);
  useEffect(() => setSelected(null), [series]);

  const bars = measure.perDay === 'total';
  const days = (series[series.length - 1].at - series[0].at) / 86400000 + 1;
  const bar = Math.max(1, Math.min(MAX_BAR, (width - 16) / days - 2));
  const padding = bars ? 8 + bar / 2 : 8;
  const include = [...(goal ? [goal] : []), ...(bars ? [0] : [])];
  const {min, max, x, y, points} = chartGeometry(series, width, HEIGHT, padding, include);
  const path = list => list.map(({at, value}) => `${x(at)},${y(value)}`).join(' ');
  const point = selected === null ? null : series[selected];

  const select = ({nativeEvent: {locationX}}) => {
    let nearest = 0;
    points.forEach((item, index) => {
      if (Math.abs(item.x - locationX) < Math.abs(points[nearest].x - locationX)) nearest = index;
    });
    setSelected(nearest);
  };

  return (
    <View style={{gap: 6}} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <Text style={styles.listMeta}>
        {point
          ? `${measure.perDay ? formatDay(point.at) : formatDateTime(point.at)}: ${formatMeasure(measure, point.value)}`
          : tAct(ACT_I18N.chartTapHint)}
      </Text>
      <Text style={styles.cardDetail}>{formatMeasure(measure, max)}</Text>
      {width ? (
        <Pressable onPress={select} accessibilityRole="image" accessibilityLabel={`${tAct(measure.label)}, ${tAct(ACT_I18N.chartMeasured)}: ${series.length}`}>
          <Svg width={width} height={HEIGHT} pointerEvents="none">
            {bars
              ? points.map((item, index) => (
                  <Rect
                    key={series[index].at}
                    x={item.x - bar / 2}
                    y={item.y}
                    width={bar}
                    height={Math.max(0, y(0) - item.y)}
                    rx={Math.min(4, bar / 3)}
                    fill={colors.primary}
                  />
                ))
              : lines.map(({source, points: list}, index) => {
                  const color = index === lines.length - 1 ? colors.primary : colors.textMuted;
                  return (
                    <React.Fragment key={source || 'all'}>
                      <Polyline points={path(list)} fill="none" stroke={color} strokeWidth={2} strokeDasharray={index === lines.length - 1 ? undefined : '2 4'} />
                      {list.length <= MAX_DOTS
                        ? list.map(({at, value}, spot) => <Circle key={`${at}-${spot}`} cx={x(at)} cy={y(value)} r={3} fill={color} />)
                        : null}
                    </React.Fragment>
                  );
                })}
            {(trend?.segments || []).map(segment => (
              <Polyline key={segment[0].at} points={path(segment)} fill="none" stroke={colors.textPrimary} strokeWidth={3} strokeLinejoin="round" />
            ))}
            {goal ? (
              <Line x1={0} x2={width} y1={y(goal)} y2={y(goal)} stroke={colors.textPrimary} strokeWidth={1.5} strokeDasharray="6 5" />
            ) : null}
            {point ? (
              <Line x1={x(point.at)} x2={x(point.at)} y1={0} y2={HEIGHT} stroke={colors.textMuted} strokeWidth={1} />
            ) : null}
          </Svg>
        </Pressable>
      ) : null}
      <Text style={styles.cardDetail}>{formatMeasure(measure, min)}</Text>
      <View style={[styles.cardHeader, {justifyContent: 'space-between'}]}>
        <Text style={styles.cardDetail}>{formatDay(series[0].at)}</Text>
        <Text style={styles.cardDetail}>{formatDay(series[series.length - 1].at)}</Text>
      </View>
      {trend || goal || lines.length > 1 ? (
        <View style={[styles.row, {rowGap: 4}]}>
          {lines.length > 1 ? (
            lines.map(({source}, index) => (
              <LegendItem
                key={source || 'none'}
                color={index === lines.length - 1 ? colors.primary : colors.textMuted}
                dashed={index < lines.length - 1}
                label={tAct(originLabel(source))}
              />
            ))
          ) : (
            <LegendItem color={colors.primary} label={tAct(ACT_I18N.chartMeasured)} />
          )}
          {trend ? <LegendItem color={colors.textPrimary} label={tActWith(ACT_I18N.chartTrend, {days: trend.window})} /> : null}
          {goal ? <LegendItem dashed color={colors.textPrimary} label={tActWith(ACT_I18N.chartGoal, {goal: formatMeasure(measure, goal)})} /> : null}
        </View>
      ) : null}
    </View>
  );
}
