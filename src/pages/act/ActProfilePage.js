import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import Profile from '@controleonline/ui-people/src/react/pages/Profile';
import {version} from '../../../package.json';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {installProfileLabels} from '../../components/act/profileLabels';

export default function ActProfilePage(props) {
  const {colors, styles} = useActTheme();
  installProfileLabels();

  return (
    <View style={styles.screen}>
      <TouchableOpacity
        style={[styles.card, styles.wide, styles.cardHeader, {margin: 16, marginBottom: 0}]}
        onPress={() => props.navigation.navigate('ActDevicesPage')}
        accessibilityRole="button">
        <View style={styles.iconBubble}>
          <MaterialCommunityIcons name="watch-variant" size={18} color={colors.primary} />
        </View>
        <View style={{flex: 1}}>
          <Text style={styles.listTitle}>{tAct(ACT_I18N.myDevices)}</Text>
          <Text style={styles.listMeta}>{tAct(ACT_I18N.myDevicesHint)}</Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
      </TouchableOpacity>
      <View style={{flex: 1}}>
        <Profile {...props} />
      </View>
      <Text style={[styles.cardDetail, {textAlign: 'center', paddingVertical: 4}]}>{`${tAct(ACT_I18N.version)} ${version}`}</Text>
    </View>
  );
}
