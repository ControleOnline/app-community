import React from 'react';
import {ActivityIndicator, Text, TouchableOpacity} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from './actStyles';

export default function ActButton({icon, label, onPress, busy = false, quiet = false}) {
  const {colors, styles} = useActTheme();
  const tint = quiet ? colors.textPrimary : colors.textInverse;
  return (
    <TouchableOpacity
      style={[styles.button, quiet && styles.buttonQuiet, busy && {opacity: 0.6}]}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button">
      {busy ? <ActivityIndicator color={tint} /> : icon ? <MaterialCommunityIcons name={icon} size={20} color={tint} /> : null}
      <Text style={[styles.buttonText, {color: tint}]}>{label}</Text>
    </TouchableOpacity>
  );
}
