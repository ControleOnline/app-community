import React, {useMemo, useState} from 'react';
import {Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import {useActTheme} from '../../components/act/actStyles';
import {ACT_I18N, tAct} from '../../components/act/i18n';
import {mockServiceCategories, mockServices} from '../../components/act/mockProfileData';
import {filterServices} from '../../components/act/serviceSearch';

export default function ActServicesSearchPage() {
  const {colors, styles} = useActTheme();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(null);
  const results = useMemo(() => filterServices(mockServices, query, category), [query, category]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View>
        <Text style={styles.sectionTitle}>{tAct(ACT_I18N.servicesTitle)}</Text>
        <Text style={styles.cardDetail}>{tAct(ACT_I18N.servicesSubtitle)}</Text>
      </View>

      <View style={[styles.card, styles.cardHeader, {flexBasis: 'auto'}]}>
        <MaterialCommunityIcons name="magnify" size={22} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={tAct(ACT_I18N.servicesSearch)}
          placeholderTextColor={colors.textPlaceholder || colors.textMuted}
          style={[styles.listTitle, {flex: 1, paddingVertical: 4}]}
          accessibilityLabel={tAct(ACT_I18N.servicesSearch)}
        />
      </View>

      <Text style={styles.sectionTitle}>{tAct(ACT_I18N.servicesCategories)}</Text>
      <View style={styles.row}>
        {mockServiceCategories.map(item => {
          const active = item.id === category;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{selected: active}}
              onPress={() => setCategory(active ? null : item.id)}
              style={[styles.badge, {backgroundColor: active ? colors.primary : colors.badgeBackground, paddingVertical: 8, paddingHorizontal: 12}]}>
              <MaterialCommunityIcons name={item.icon} size={16} color={active ? colors.textInverse : colors.primary} />
              <Text style={[styles.badgeText, {color: active ? colors.textInverse : colors.textPrimary, fontSize: 13}]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.card, {flexBasis: 'auto'}]}>
        <Text style={styles.sectionTitle}>{tAct(ACT_I18N.servicesFeatured)}</Text>
        {results.length === 0 ? <Text style={styles.cardDetail}>{tAct(ACT_I18N.servicesEmpty)}</Text> : null}
        {results.map(service => (
          <View key={service.id} style={styles.listItem}>
            <View style={styles.iconBubble}>
              <MaterialCommunityIcons name={service.icon} size={18} color={colors.primary} />
            </View>
            <View style={{flex: 1}}>
              <Text style={styles.listTitle}>{service.name}</Text>
              <Text style={styles.listMeta}>{service.meta}</Text>
            </View>
            <View style={[styles.badge, {backgroundColor: colors.primary}]}>
              <Text style={styles.badgeText}>{`${service.discount}% ${tAct(ACT_I18N.discount)}`}</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
