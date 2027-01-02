import React, {useState} from 'react';
import {Text, View} from 'react-native';
import Svg, {Circle, Polyline} from 'react-native-svg';
import {useActTheme} from './actStyles';
import {formatDate} from './actFormat';
import {formatMeasure} from './measures';
import {chartGeometry} from '../../act/health/history';

const HEIGHT = 180;
const MAX_DOTS = 60;

export default function ActLineChart({series, measure}) {
  const {colors, styles} = useActTheme();
  const [width, setWidth] = useState(0);
  const {points, min, max} = chartGeometry(series, width, HEIGHT);
  const day = at => formatDate(new Date(at - new Date(at).getTimezoneOffset() * 60000).toISOString());

  return (
    <View style={{gap: 6}} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <Text style={styles.cardDetail}>{formatMeasure(measure, max)}</Text>
      {width ? (
        <Svg width={width} height={HEIGHT}>
          <Polyline points={points.map(({x, y}) => `${x},${y}`).join(' ')} fill="none" stroke={colors.primary} strokeWidth={2} />
          {points.length <= MAX_DOTS
            ? points.map(({x, y}, index) => <Circle key={series[index].at} cx={x} cy={y} r={3} fill={colors.primary} />)
            : null}
        </Svg>
      ) : null}
      <Text style={styles.cardDetail}>{formatMeasure(measure, min)}</Text>
      <View style={[styles.cardHeader, {justifyContent: 'space-between'}]}>
        <Text style={styles.cardDetail}>{day(series[0].at)}</Text>
        <Text style={styles.cardDetail}>{day(series[series.length - 1].at)}</Text>
      </View>
    </View>
  );
}
