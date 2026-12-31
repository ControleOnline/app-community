import React, {useEffect, useState} from 'react';
import {ScrollView, Text, TextInput, View} from 'react-native';
import ActButton from '../../components/act/ActButton';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {fetchGoals, saveGoals} from '../../act/health/healthApi';
import {goalsToForm, parseGoals} from '../../act/health/goals';

const FIELDS = [
  {name: 'weight', label: ACT_I18N.goalWeight},
  {name: 'steps', label: ACT_I18N.goalSteps},
  {name: 'calories', label: ACT_I18N.goalCalories},
];

export default function ActGoalsPage({navigation}) {
  const {styles} = useActTheme();
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetchGoals()
      .then(goals => active && setForm(goalsToForm(goals)))
      // Saving over goals that could not be read would erase them.
      .catch(() => active && setMessage(tAct(ACT_I18N.summaryFailedEmpty)));
    return () => {
      active = false;
    };
  }, []);

  const save = async () => {
    const goals = parseGoals(form);
    if (!goals) {
      setMessage(tAct(ACT_I18N.goalsInvalid));
      return;
    }
    setBusy(true);
    try {
      await saveGoals(goals);
      navigation.goBack();
    } catch {
      setMessage(tAct(ACT_I18N.saveFailed));
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.cardDetail}>{tAct(ACT_I18N.goalsHint)}</Text>
      {form
        ? FIELDS.map(({name, label}) => (
            <View key={name} style={{gap: 6}}>
              <Text style={styles.listTitle}>{tAct(label)}</Text>
              <TextInput
                style={styles.input}
                keyboardType="decimal-pad"
                value={form[name]}
                onChangeText={value => setForm(previous => ({...previous, [name]: value}))}
                accessibilityLabel={tAct(label)}
              />
            </View>
          ))
        : null}
      {message ? <Text style={styles.listTitle}>{message}</Text> : null}
      {form ? <ActButton icon="check" label={tAct(ACT_I18N.save)} onPress={save} busy={busy} /> : null}
    </ScrollView>
  );
}
