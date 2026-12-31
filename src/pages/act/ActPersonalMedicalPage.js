import React, {useCallback, useState} from 'react';
import {ActivityIndicator, ScrollView, Text, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useStore} from '@store';
import {getAvatarDisplayName} from '@controleonline/ui-common/src/react/utils/userAvatar';
import {fetchPerson} from '../../act/health/healthApi';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {personRows} from '../../components/act/personRows';

function InfoSection({title, icon, children}) {
  const {colors, styles} = useActTheme();
  return (
    <View style={[styles.card, styles.wide]}>
      <View style={styles.cardHeader}>
        <View style={styles.iconBubble}>
          <MaterialCommunityIcons name={icon} size={18} color={colors.primary} />
        </View>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

export default function ActPersonalMedicalPage() {
  const {colors, styles} = useActTheme();
  const {user} = useStore('auth')?.getters || {};
  const name = user ? getAvatarDisplayName(user) : '';
  const [state, setState] = useState({data: null, failed: false});

  useFocusEffect(
    useCallback(() => {
      let active = true;
      fetchPerson()
        .then(data => active && setState({data, failed: false}))
        .catch(() => active && setState(previous => ({...previous, failed: true})));
      return () => {
        active = false;
      };
    }, []),
  );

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

      <InfoSection title={tAct(ACT_I18N.personalData)} icon="account-outline">
        {!state.data && !state.failed ? <ActivityIndicator color={colors.primary} /> : null}
        {!state.data && state.failed ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.personFailed)}</Text> : null}
        {state.data
          ? personRows(state.data, name).map(({icon, label, value}) => (
              <View key={label.key} style={styles.listItem}>
                <MaterialCommunityIcons name={icon} size={20} color={colors.textMuted} />
                <View style={{flex: 1}}>
                  <Text style={styles.listMeta}>{tAct(label)}</Text>
                  <Text style={value ? styles.listTitle : styles.listMeta}>{value || tAct(ACT_I18N.notInformed)}</Text>
                </View>
              </View>
            ))
          : null}
      </InfoSection>
      <InfoSection title={tAct(ACT_I18N.medicalData)} icon="medical-bag">
        <Text style={styles.cardDetail}>{tAct(ACT_I18N.medicalEmpty)}</Text>
      </InfoSection>
    </ScrollView>
  );
}
