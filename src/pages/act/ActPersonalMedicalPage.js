import React from 'react';
import {ScrollView, Text, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useStore} from '@store';
import {getAvatarDisplayName} from '@controleonline/ui-common/src/react/utils/userAvatar';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {mockPersonalInfo} from '../../components/act/mockProfileData';

function InfoSection({title, icon, rows, styles, colors}) {
  return (
    <View style={[styles.card, {flexBasis: 'auto'}]}>
      <View style={styles.cardHeader}>
        <View style={styles.iconBubble}>
          <MaterialCommunityIcons name={icon} size={18} color={colors.primary} />
        </View>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {rows.map(row => (
        <View key={row.label} style={styles.listItem}>
          <MaterialCommunityIcons name={row.icon} size={20} color={colors.textMuted} />
          <View style={{flex: 1}}>
            <Text style={styles.listMeta}>{row.label}</Text>
            <Text style={styles.listTitle}>{row.value}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export default function ActPersonalMedicalPage() {
  const {colors, styles} = useActTheme();
  const {user} = useStore('auth')?.getters || {};
  const name = user ? getAvatarDisplayName(user) : '';

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={styles.heroLabel}>{tAct(ACT_I18N.personalTitle)}</Text>
        {name ? <Text style={[styles.heroValue, {fontSize: 26}]}>{name}</Text> : null}
        <View style={[styles.cardHeader, {alignItems: 'flex-start'}]}>
          <MaterialCommunityIcons name="shield-lock-outline" size={16} color={colors.textInverse} />
          <Text style={[styles.heroDetail, {flex: 1}]}>{tAct(ACT_I18N.privacyNote)}</Text>
        </View>
      </View>

      <InfoSection title={tAct(ACT_I18N.personalData)} icon="account-outline" rows={mockPersonalInfo.personal} styles={styles} colors={colors} />
      <InfoSection title={tAct(ACT_I18N.medicalData)} icon="medical-bag" rows={mockPersonalInfo.medical} styles={styles} colors={colors} />
      <InfoSection title={tAct(ACT_I18N.emergencyContact)} icon="phone-alert-outline" rows={mockPersonalInfo.emergency} styles={styles} colors={colors} />
    </ScrollView>
  );
}
