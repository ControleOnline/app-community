import React, {useState} from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from './actStyles';
import {SUBJECT_ICONS, sectionText, subjectLabel} from './agendaTexts';
import {ACT_I18N, tAct} from './i18n';
import {showDay} from '../../act/health/log/agenda';

/** The records of a day, each split by subject. */
export default function ActLogDay({day, records, onDelete}) {
  const {colors, styles} = useActTheme();
  const [asking, setAsking] = useState(null);
  return (
    <View style={[styles.card, styles.wide]}>
      <Text style={styles.sectionTitle}>{showDay(day)}</Text>
      {records.map(({entry, sections}) => (
        <View key={entry.id} style={{borderTopWidth: 1, borderTopColor: colors.cardBorder, paddingTop: 10, gap: 10}}>
          {entry.time ? <Text style={styles.listMeta}>{entry.time}</Text> : null}
          {sections.map(section => (
            <View key={section.subject} style={[styles.cardHeader, {alignItems: 'flex-start'}]}>
              <MaterialCommunityIcons name={SUBJECT_ICONS[section.subject]} size={20} color={colors.primary} />
              <View style={{flex: 1}}>
                <Text style={styles.listMeta}>{subjectLabel(section.subject)}</Text>
                <Text selectable style={[styles.listTitle, {fontWeight: '400'}]}>{sectionText(section)}</Text>
              </View>
            </View>
          ))}
          <TouchableOpacity onPress={() => (asking === entry.id ? onDelete(entry) : setAsking(entry.id))} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>{tAct(asking === entry.id ? ACT_I18N.agendaDeleteConfirm : ACT_I18N.agendaDelete)}</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}
