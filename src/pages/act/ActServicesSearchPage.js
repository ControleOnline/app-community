import React from 'react';
import {ScrollView, Text, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';

// No service catalog exists yet; the search comes back together with real partners.
export default function ActServicesSearchPage() {
  const {colors, styles} = useActTheme();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.sectionTitle}>{tAct(ACT_I18N.servicesTitle)}</Text>
        <Text style={styles.cardDetail}>{tAct(ACT_I18N.servicesSubtitle)}</Text>
      </View>
      <View style={[styles.card, styles.wide, {alignItems: 'center', paddingVertical: 32}]}>
        <MaterialCommunityIcons name="magnify" size={40} color={colors.primary} />
        <Text style={styles.sectionTitle}>{tAct(ACT_I18N.servicesSoon)}</Text>
        <Text style={[styles.cardDetail, {textAlign: 'center'}]}>{tAct(ACT_I18N.servicesSoonDetail)}</Text>
      </View>
    </ScrollView>
  );
}
