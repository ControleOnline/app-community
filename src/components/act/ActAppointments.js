import React from 'react';
import {Text, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {formatDateTime} from './actFormat';

export default function ActAppointments({appointments}) {
  const {colors, styles} = useActTheme();

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.appointments)}</Text>
      {appointments.length === 0 ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.noAppointments)}</Text> : null}
      {appointments.map(item => (
        <View key={item.id} style={styles.listItem}>
          <View style={styles.iconBubble}>
            <MaterialCommunityIcons name="calendar-heart" size={18} color={colors.primary} />
          </View>
          <View style={{flex: 1}}>
            <Text style={styles.listTitle}>{item.title}</Text>
            <Text style={styles.listMeta}>{`${formatDateTime(item.at)} · ${item.professional}`}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}
