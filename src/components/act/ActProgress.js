import React from 'react';
import {ActivityIndicator, Text, View} from 'react-native';
import {useActTheme} from './actStyles';

export default function ActProgress({text}) {
  const {colors, styles} = useActTheme();
  return (
    <View style={[styles.card, styles.wide, styles.cardHeader]}>
      <ActivityIndicator color={colors.primary} />
      <Text style={[styles.listTitle, {flex: 1}]}>{text}</Text>
    </View>
  );
}
