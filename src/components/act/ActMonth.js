import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {dayText, monthGrid} from '../../act/health/log/agenda';

const WEEK = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

/** A month with a dot on each day that has records. */
export default function ActMonth({year, month, marked, selected, onSelect, onMove}) {
  const {colors, styles} = useActTheme();
  const title = new Date(year, month, 1).toLocaleDateString('pt-BR', {month: 'long', year: 'numeric'});
  const arrow = (icon, label, step) => (
    <TouchableOpacity style={[styles.chip, {paddingHorizontal: 0}]} onPress={() => onMove(step)} accessibilityRole="button" accessibilityLabel={tAct(label)}>
      <MaterialCommunityIcons name={icon} size={24} color={colors.textPrimary} />
    </TouchableOpacity>
  );
  return (
    <View style={[styles.card, styles.wide]}>
      <View style={styles.cardHeader}>
        {arrow('chevron-left', ACT_I18N.agendaPrevious, -1)}
        <Text style={[styles.sectionTitle, {flex: 1, textAlign: 'center'}]}>{title}</Text>
        {arrow('chevron-right', ACT_I18N.agendaNext, 1)}
      </View>
      <View style={{flexDirection: 'row'}}>
        {WEEK.map((name, index) => <Text key={index} style={[styles.listMeta, {flex: 1, textAlign: 'center'}]}>{name}</Text>)}
      </View>
      {monthGrid(year, month).map((week, row) => (
        <View key={row} style={{flexDirection: 'row'}}>
          {week.map((day, column) => {
            const value = day && dayText(year, month, day);
            const active = value && value === selected;
            const has = marked.has(value);
            return (
              <TouchableOpacity
                key={column}
                disabled={!has}
                onPress={() => onSelect(active ? null : value)}
                accessibilityRole={has ? 'button' : undefined}
                accessibilityState={{selected: Boolean(active)}}
                style={{flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: active ? colors.primary : undefined}}>
                <Text style={[has ? styles.listTitle : styles.listMeta, active && {color: colors.textInverse}]}>{day || ''}</Text>
                <View style={{width: 6, height: 6, borderRadius: 3, backgroundColor: has ? (active ? colors.textInverse : colors.primary) : undefined}} />
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
}
