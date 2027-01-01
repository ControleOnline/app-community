import React, {useEffect, useState} from 'react';
import {ActivityIndicator, ScrollView, Text, View} from 'react-native';
import {useActTheme} from '../../components/act/actStyles';
import {planItemTexts, planLabel, planPeriod} from '../../components/act/agendaTexts';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {fetchPlans} from '../../act/health/log/logApi';

/** A plan exactly as it was written, grouped by meal or by day of the week. */
export default function ActPlanPage({route}) {
  const {colors, styles} = useActTheme();
  const id = route?.params?.id;
  const [plan, setPlan] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPlans()
      .then(plans => {
        const found = plans.find(item => String(item.id) === String(id));
        if (active) found ? setPlan(found) : setFailed(true);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [id]);

  if (!plan) {
    return (
      <View style={[styles.screen, styles.content]}>
        {failed ? <Text style={styles.listTitle}>{tAct(ACT_I18N.agendaFailed)}</Text> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  const groups = [];
  (plan.items || []).map(item => planItemTexts(plan.type, item)).forEach(({group, ...item}) => {
    const last = groups[groups.length - 1];
    if (last && last.group === group) last.items.push(item);
    else groups.push({group, items: [item]});
  });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={[styles.heroValue, {fontSize: 24}]}>{planLabel(plan.type)}</Text>
        <Text style={styles.heroDetail}>{planPeriod(plan)}</Text>
      </View>
      {plan.type === 'protocol' ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.planRecordOnly)}</Text> : null}
      {groups.map(({group, items}, index) => (
        <View key={index} style={[styles.card, styles.wide]}>
          {group ? <Text style={styles.sectionTitle}>{group}</Text> : null}
          {items.map(({title, details}, place) => (
            <View key={place} style={[styles.listItem, !group && !place && {borderTopWidth: 0}]}>
              <View style={{flex: 1}}>
                {title ? <Text style={styles.listTitle}>{title}</Text> : null}
                {details.map(text => <Text key={text} selectable style={styles.cardDetail}>{text}</Text>)}
              </View>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
