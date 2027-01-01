import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {useActTheme} from './actStyles';

/** One choice among a few, tall enough for the thumb. `even` shares the width of the line. */
export default function ActChips({options, selected, onSelect, even = false}) {
  const {colors, styles} = useActTheme();
  return (
    <View style={[styles.row, {gap: 8}]}>
      {options.map(({id, label}) => {
        const active = id === selected;
        return (
          <TouchableOpacity
            key={id}
            onPress={() => onSelect(id)}
            accessibilityRole="button"
            accessibilityState={{selected: active}}
            style={[styles.chip, even && {flex: 1, paddingHorizontal: 4}, active && {backgroundColor: colors.primary}]}>
            <Text style={[styles.chipText, active && {color: colors.textInverse}]} numberOfLines={1}>{label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
