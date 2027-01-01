import React from 'react';
import {Text, View} from 'react-native';
import ActButton from './ActButton';
import ActChips from './ActChips';
import {useActTheme} from './actStyles';
import {weighings} from './actFormat';
import {ACT_I18N, tAct, tActWith} from './i18n';

const YEARS_OFFERED = 6;
const two = value => String(value).padStart(2, '0');
const dateText = ({day, month}, year) => `${two(day)}/${two(month)}${year ? `/${year}` : ''}`;

/** The file has no year at all: the person says the year of the newest weighing. */
export function ActImportYear({parsed, onYear, onCancel}) {
  const {styles} = useActTheme();
  const now = new Date().getFullYear();
  const years = Array.from({length: YEARS_OFFERED}, (_, index) => ({id: now - index, label: String(now - index)}));
  return (
    <View style={[styles.card, styles.wide, {gap: 12}]}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.importAskYear)}</Text>
      <Text style={styles.cardDetail}>{tActWith(ACT_I18N.importAskYearHint, {date: dateText(parsed.entries[0])})}</Text>
      <ActChips options={years} onSelect={onYear} />
      <ActButton quiet label={tAct(ACT_I18N.importCancel)} onPress={onCancel} />
    </View>
  );
}

const explain = ({period, entries}) => {
  if (entries.every(({year}) => year)) return tAct(ACT_I18N.importYearsInFile);
  if (!period) return tAct(ACT_I18N.importYearsNoPeriod);
  return tActWith(ACT_I18N.importYearsHint, {from: dateText(period.start, period.start.year), to: dateText(period.end, period.end.year)});
};

/** The proposed years, one line per group; the doubtful ones are marked and can be changed. */
export default function ActImportYears({parsed, blocks, onYear, onConfirm, onCancel}) {
  const {colors, styles} = useActTheme();
  return (
    <View style={[styles.card, styles.wide, {gap: 12}]}>
      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.importYears)}</Text>
      <Text style={styles.cardDetail}>{explain(parsed)}</Text>
      {blocks.map(({entries, options, year, doubt, byAge}, index) => (
        <View key={`${entries[0].line}`} style={{gap: 6, borderTopWidth: 1, borderTopColor: colors.cardBorder, paddingTop: 10}}>
          <Text style={styles.listTitle}>{year}</Text>
          <Text style={styles.cardDetail}>
            {tActWith(ACT_I18N.importRange, {
              count: weighings(entries.length), from: dateText(entries[entries.length - 1], year), to: dateText(entries[0], year),
            })}
          </Text>
          {doubt ? (
            <>
              <Text style={styles.listMeta}>{tAct(byAge ? ACT_I18N.importYearByAge : ACT_I18N.importYearDoubt)}</Text>
              <ActChips options={options.map(option => ({id: option, label: String(option)}))} selected={year} onSelect={option => onYear(index, option)} />
            </>
          ) : null}
        </View>
      ))}
      <ActButton icon="check" label={tAct(ACT_I18N.importYearsRight)} onPress={onConfirm} />
      <ActButton quiet label={tAct(ACT_I18N.importCancel)} onPress={onCancel} />
    </View>
  );
}
