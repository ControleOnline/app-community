import React, {useState} from 'react';
import {Share, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {version as appVersion} from '../../../package.json';
import {reportText} from '../../act/health/watches/report';
import ActButton from './ActButton';
import {useActTheme} from './actStyles';
import {ACT_I18N, tAct} from './i18n';
import {historyTexts, settingTexts, visitText, watchDetails} from './watchTexts';

function Link({label, onPress}) {
  const {styles} = useActTheme();
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" hitSlop={8}>
      <Text style={styles.link}>{label}</Text>
    </TouchableOpacity>
  );
}

/** One registered watch: result of the last visit, name, diagnosis and removal. */
export default function ActWatchCard({watch, onRename, onRemove}) {
  const {colors, styles} = useActTheme();
  const [name, setName] = useState(null);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  const text = open && watch.report ? reportText({name: watch.name, report: watch.report, appVersion}) : '';

  return (
    <View style={[styles.card, styles.wide]}>
      <View style={styles.cardHeader}>
        <View style={styles.iconBubble}>
          <MaterialCommunityIcons name="watch-variant" size={18} color={colors.primary} />
        </View>
        {name === null ? (
          <Text style={[styles.listTitle, {flex: 1}]}>{watch.name}</Text>
        ) : (
          <TextInput
            style={[styles.input, {flex: 1}]}
            value={name}
            onChangeText={setName}
            maxLength={60}
            autoFocus
            accessibilityLabel={tAct(ACT_I18N.watchName)}
          />
        )}
      </View>
      <Text style={styles.listTitle}>{visitText(watch.last)}</Text>
      {[...watchDetails(watch), ...settingTexts(watch), ...historyTexts(watch)].map(line => (
        <Text key={line} style={styles.cardDetail}>{line}</Text>
      ))}
      <View style={[styles.row, {gap: 20, paddingTop: 6}]}>
        <Link
          label={tAct(name === null ? ACT_I18N.rename : ACT_I18N.save)}
          onPress={() => {
            if (name !== null) onRename(watch.address, name);
            setName(name === null ? watch.name : null);
          }}
        />
        {watch.report ? <Link label={tAct(ACT_I18N.watchDiagnostic)} onPress={() => setOpen(!open)} /> : null}
        <Link
          label={tAct(asking ? ACT_I18N.confirmRemove : ACT_I18N.remove)}
          onPress={() => (asking ? onRemove(watch.address) : setAsking(true))}
        />
      </View>
      {text ? (
        <>
          <Text style={styles.cardDetail} selectable>{text}</Text>
          <ActButton quiet icon="share-variant" label={tAct(ACT_I18N.watchShare)} onPress={() => Share.share({message: text}).catch(() => {})} />
        </>
      ) : null}
    </View>
  );
}
