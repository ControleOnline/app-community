import React, {useCallback, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import ActButton from '../../components/act/ActButton';
import ActLogDay from '../../components/act/ActLogDay';
import ActMonth from '../../components/act/ActMonth';
import {useActTheme} from '../../components/act/actStyles';
import {planIcon, planLabel, planPeriod, subjectLabel} from '../../components/act/agendaTexts';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {SUBJECTS, dayText, daysOf} from '../../act/health/log/agenda';
import {fetchLog, fetchPlans, isMissing, removeEntry} from '../../act/health/log/logApi';

const thisMonth = () => ({year: new Date().getFullYear(), month: new Date().getMonth()});

function Filters({filters, onToggle}) {
  const {colors, styles} = useActTheme();
  return (
    <View style={[styles.row, {gap: 8}]}>
      {SUBJECTS.map(subject => {
        const active = filters.includes(subject);
        return (
          <TouchableOpacity
            key={subject}
            onPress={() => onToggle(subject)}
            accessibilityRole="button"
            accessibilityState={{selected: active}}
            style={[styles.chip, active && {backgroundColor: colors.primary}]}>
            <Text style={[styles.chipText, active && {color: colors.textInverse}]}>{subjectLabel(subject)}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Plans({plans, onOpen}) {
  const {colors, styles} = useActTheme();
  if (!plans.length) return null;
  return (
    <View style={[styles.card, styles.wide]}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.plansTitle)}</Text>
      {plans.map(plan => (
        <TouchableOpacity key={plan.id} style={styles.listItem} onPress={() => onOpen(plan)} accessibilityRole="button">
          <MaterialCommunityIcons name={planIcon(plan.type)} size={20} color={colors.primary} />
          <View style={{flex: 1}}>
            <Text style={styles.listTitle}>{planLabel(plan.type)}</Text>
            <Text style={styles.listMeta}>{planPeriod(plan)}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function ActAgendaPage({navigation}) {
  const {colors, styles} = useActTheme();
  const [{year, month}, setMonth] = useState(thisMonth);
  const [state, setState] = useState({entries: null, plans: [], error: null});
  const [filters, setFilters] = useState([]);
  const [selected, setSelected] = useState(null);
  const run = useRef(0);

  const load = useCallback(async () => {
    const current = ++run.current;
    const show = next => current === run.current && setState(next);
    show({entries: null, plans: [], error: null});
    try {
      const last = new Date(year, month + 1, 0).getDate();
      const [entries, plans] = await Promise.all([fetchLog({from: dayText(year, month, 1), to: dayText(year, month, last)}), fetchPlans()]);
      show({entries, plans, error: null});
    } catch (error) {
      show({entries: [], plans: [], error: isMissing(error) ? ACT_I18N.agendaMissing : ACT_I18N.agendaFailed});
    }
  }, [year, month]);

  useFocusEffect(
    useCallback(() => {
      load();
      return () => {
        run.current++;
      };
    }, [load]),
  );

  const move = step => {
    const next = new Date(year, month + step, 1);
    setSelected(null);
    setMonth({year: next.getFullYear(), month: next.getMonth()});
  };
  const remove = async entry => {
    try {
      await removeEntry(entry.id);
      await load();
    } catch {
      setState(previous => ({...previous, error: ACT_I18N.saveFailed}));
    }
  };

  const {entries, plans, error} = state;
  const days = useMemo(() => daysOf(entries || [], filters), [entries, filters]);
  const marked = useMemo(() => new Set(days.map(({day}) => day)), [days]);
  const shown = selected && marked.has(selected) ? days.filter(({day}) => day === selected) : days;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ActMonth year={year} month={month} marked={marked} selected={selected} onSelect={setSelected} onMove={move} />
      <Filters filters={filters} onToggle={subject => setFilters(list => (list.includes(subject) ? list.filter(item => item !== subject) : [...list, subject]))} />
      {error ? <Text style={styles.listTitle}>{tAct(error)}</Text> : null}
      {!entries ? <ActivityIndicator color={colors.primary} /> : null}
      {entries && !error && !days.length ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.agendaEmpty)}</Text> : null}
      {shown.length < days.length ? <ActButton quiet label={tAct(ACT_I18N.agendaWholeMonth)} onPress={() => setSelected(null)} /> : null}
      {shown.map(({day, records}) => <ActLogDay key={day} day={day} records={records} onDelete={remove} />)}
      <Plans plans={plans} onOpen={plan => navigation.navigate('ActPlanPage', {id: plan.id})} />
      <ActButton icon="file-upload-outline" label={tAct(ACT_I18N.agendaImport)} onPress={() => navigation.navigate('ActAgendaImportPage')} />
    </ScrollView>
  );
}
