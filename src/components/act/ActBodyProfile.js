import React, {useEffect, useState} from 'react';
import {Text, TextInput, View} from 'react-native';
import ActButton from './ActButton';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {parseHeightCm, readBodyProfile, saveBodyProfile} from '../../act/health/bodyProfile';
import {syncMetrics} from '../../act/health/healthApi';
import {completeLastWeighing} from '../../act/health/scaleReading';
import {toIsoLocal} from '../../act/health/time';

const SEXES = [
  {id: 'male', label: ACT_I18N.male},
  {id: 'female', label: ACT_I18N.female},
];

// Without a device, so no "profile" entry shows up among the person's devices. Kept on the phone
// either way; it goes again with the next save if there is no connection now.
const sendHeight = heightCm =>
  syncMetrics({
    metrics: [{type: 'height', value: heightCm / 100, measuredAt: toIsoLocal(Date.now()), externalId: 'profile:height'}],
  }).catch(() => {});

/** Height and sex, asked once: without them the impedance cannot become body composition. */
export default function ActBodyProfile({onSaved}) {
  const {styles} = useActTheme();
  const [height, setHeight] = useState('');
  const [sex, setSex] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    readBodyProfile().then(profile => {
      if (!active || !profile) return;
      setHeight(String(profile.heightCm));
      setSex(profile.sex);
    });
    return () => {
      active = false;
    };
  }, []);

  const save = async () => {
    const heightCm = parseHeightCm(height);
    if (!heightCm || !sex) {
      setMessage(ACT_I18N.bodyProfileInvalid);
      return;
    }
    setBusy(true);
    try {
      await saveBodyProfile({heightCm, sex});
      await sendHeight(heightCm);
      const completed = await completeLastWeighing();
      setMessage(ACT_I18N.bodyProfileSaved);
      onSaved?.(completed);
    } catch {
      setMessage(ACT_I18N.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, styles.wide]}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.bodyProfile)}</Text>
      <Text style={styles.cardDetail}>{tAct(ACT_I18N.bodyProfileHint)}</Text>
      <TextInput
        style={styles.input}
        keyboardType="decimal-pad"
        value={height}
        onChangeText={setHeight}
        placeholder={tAct(ACT_I18N.height)}
        accessibilityLabel={tAct(ACT_I18N.height)}
      />
      <View style={styles.row}>
        {SEXES.map(({id, label}) => (
          <ActButton key={id} quiet={sex !== id} label={tAct(label)} onPress={() => setSex(id)} />
        ))}
      </View>
      <ActButton icon="check" label={tAct(ACT_I18N.save)} onPress={save} busy={busy} />
      {message ? <Text style={styles.cardDetail}>{tAct(message)}</Text> : null}
    </View>
  );
}
