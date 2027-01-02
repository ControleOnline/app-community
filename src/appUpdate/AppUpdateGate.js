/*
 * Update notice and minimum-version block of every app (app-community#2258, item 4), following the
 * accepted Design/UX prototype: a solid strip in the layout flow, above the content, that never covers the
 * work, and a full screen in place of the app when the version is below the minimum (never a crash).
 * One main action per state; support and details stay as a link or behind "?".
 */
import React, {useMemo, useState} from 'react';
import {Linking, Modal, Platform, Pressable, Text, TouchableOpacity, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import {env as APP_ENV} from '@env';
import {useStore} from '@store';
import {app_type} from '@appType';
import useAppUpdate from './useAppUpdate';
import {appUpdateText} from './appUpdateTexts';
import {createStyles, resolveUpdateColors, solidTint} from './AppUpdateGate.styles';

const SUPPORT_URL = APP_ENV?.SUPPORT_URL || 'https://ajuda.controleonline.com';

const HelpSheet = ({visible, onClose, styles, actionLabel}) => {
  const web = Platform.OS === 'web';
  const steps = (web ? ['help_web_1', 'help_web_2', 'help_web_3'] : ['help_store_1', 'help_store_2', 'help_store_3']).map(
    key => appUpdateText(key, {action: actionLabel}),
  );
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} testID="app-update-help-backdrop">
        <Pressable style={styles.sheet} onPress={() => {}} testID="app-update-help">
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {appUpdateText('help_title')}
          </Text>
          {steps.map((step, index) => (
            <View key={step} style={styles.sheetStep}>
              <Text style={styles.sheetStepNumber}>{`${index + 1}.`}</Text>
              <Text style={styles.sheetStepText}>{step}</Text>
            </View>
          ))}
          <TouchableOpacity style={styles.sheetClose} onPress={onClose} accessibilityRole="button">
            <Text style={styles.sheetCloseText}>{appUpdateText('close')}</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const HelpButton = ({styles, onPress}) => (
  <TouchableOpacity
    style={styles.helpButton}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={appUpdateText('help_button')}
    testID="app-update-help-button">
    <Text style={styles.helpButtonText}>?</Text>
  </TouchableOpacity>
);

const PrimaryButton = ({styles, label, onPress, disabled, style, testID}) => (
  <TouchableOpacity
    style={[styles.primaryButton, style, disabled && styles.disabled]}
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    testID={testID}>
    <Text style={styles.primaryButtonText}>{label}</Text>
  </TouchableOpacity>
);

const LinkButton = ({styles, label, onPress, testID, style}) => (
  <TouchableOpacity style={[styles.linkButton, style]} onPress={onPress} accessibilityRole="button" testID={testID}>
    <Text style={styles.linkButtonText}>{label}</Text>
  </TouchableOpacity>
);

const Banner = ({update, styles, palette, onHelp}) => {
  const {phase, availableVersion, currentVersion, percent, busy} = update;
  const tone = phase === 'error' ? palette.error : phase === 'success' ? palette.success : palette.info;
  const icon = {notice: 'info', downloading: 'download', ready: 'refresh-cw', error: 'alert-circle', success: 'check-circle'}[phase];
  let title = '';
  let message = '';
  let actions = null;
  if (phase === 'notice') {
    title = availableVersion
      ? appUpdateText('notice_title', {available: availableVersion})
      : appUpdateText('notice_title_generic');
    message = appUpdateText('notice_current', {current: currentVersion});
    actions = (
      <>
        <HelpButton styles={styles} onPress={onHelp} />
        <LinkButton styles={styles} label={appUpdateText('later')} onPress={update.later} testID="app-update-later" />
        <PrimaryButton styles={styles} label={appUpdateText('update')} onPress={update.update} disabled={busy} testID="app-update-update" />
      </>
    );
  } else if (phase === 'downloading') {
    title = appUpdateText('downloading_title', {percent});
    message = appUpdateText('downloading_message');
  } else if (phase === 'ready') {
    title = appUpdateText('ready_title');
    actions = <PrimaryButton styles={styles} label={appUpdateText('restart')} onPress={update.restart} testID="app-update-restart" />;
  } else if (phase === 'error') {
    title = appUpdateText('error_title');
    message = appUpdateText('error_message');
    actions = (
      <>
        <LinkButton
          styles={styles}
          label={appUpdateText(Platform.OS === 'web' ? 'reload_page' : 'open_play_store')}
          onPress={Platform.OS === 'web' ? update.reloadWeb : update.openStore}
          testID="app-update-manual"
        />
        <PrimaryButton styles={styles} label={appUpdateText('try_again')} onPress={update.update} disabled={busy} testID="app-update-retry" />
      </>
    );
  } else if (phase === 'success') {
    title = appUpdateText('success', {available: availableVersion || currentVersion});
  }

  return (
    <SafeAreaView edges={['top']} style={styles.bannerLayer} pointerEvents="box-none">
      <View
        style={[styles.banner, {backgroundColor: solidTint(tone, palette.card, 10), borderColor: solidTint(tone, palette.card, 35)}]}
        accessibilityRole={phase === 'error' ? 'alert' : 'summary'}
        accessibilityLiveRegion="polite"
        testID={`app-update-banner-${phase}`}>
        <View style={styles.bannerRow}>
          <Icon name={icon} size={18} color={tone} style={styles.bannerIcon} />
          <View style={styles.bannerTexts}>
            <Text style={styles.bannerTitle}>{title}</Text>
            {!!message && <Text style={styles.bannerMessage}>{message}</Text>}
          </View>
        </View>
        {phase === 'downloading' && (
          <View style={styles.progressTrack} accessibilityRole="progressbar" accessibilityValue={{min: 0, max: 100, now: percent}}>
            <View style={[styles.progressFill, {width: `${percent}%`}]} />
          </View>
        )}
        {actions && <View style={styles.bannerActions}>{actions}</View>}
      </View>
    </SafeAreaView>
  );
};

const BlockScreen = ({update, styles, palette, onHelp}) => (
  <SafeAreaView style={styles.blockScreen} testID="app-update-blocked">
    <View style={styles.blockCard}>
      <View style={styles.blockHelp}>
        <HelpButton styles={styles} onPress={onHelp} />
      </View>
      <View style={styles.blockIcon}>
        <Icon name="arrow-up" size={24} color={palette.primary} />
      </View>
      <Text style={styles.blockTitle} accessibilityRole="header">
        {appUpdateText('blocked_title')}
      </Text>
      <Text style={styles.blockMessage}>{appUpdateText('blocked_message')}</Text>
      <View style={styles.versionsRow}>
        <View style={styles.versionBox}>
          <Text style={styles.versionLabel}>{appUpdateText('blocked_current')}</Text>
          <Text style={styles.versionValue} testID="app-update-current-version">
            {update.currentVersion}
          </Text>
        </View>
        {/* Native gets no version name from Play (only a versionCode): show just the current one. */}
        {!!update.availableVersion && (
          <View style={[styles.versionBox, styles.versionBoxAvailable]}>
            <Text style={styles.versionLabel}>{appUpdateText('blocked_available')}</Text>
            <Text style={styles.versionValue} testID="app-update-available-version">
              {update.availableVersion}
            </Text>
          </View>
        )}
      </View>
      <PrimaryButton
        styles={styles}
        style={styles.blockPrimary}
        label={appUpdateText(update.busy ? 'updating' : 'update_now')}
        onPress={update.updateNow}
        disabled={update.busy}
        testID="app-update-update-now"
      />
      <LinkButton
        styles={styles}
        style={styles.blockSupport}
        label={appUpdateText('support')}
        onPress={() => Linking.openURL(SUPPORT_URL).catch(() => {})}
        testID="app-update-support"
      />
    </View>
  </SafeAreaView>
);

export default function AppUpdateGate({children}) {
  const update = useAppUpdate({appType: app_type, env: APP_ENV});
  const themeColors = useStore('theme')?.getters?.colors;
  const palette = useMemo(() => resolveUpdateColors(themeColors), [themeColors]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [helpOpen, setHelpOpen] = useState(false);

  const blocked = update.phase === 'blocked';
  const showBanner = ['notice', 'downloading', 'ready', 'error', 'success'].includes(update.phase);
  const help = (
    <HelpSheet
      visible={helpOpen}
      onClose={() => setHelpOpen(false)}
      styles={styles}
      actionLabel={appUpdateText(blocked ? 'update_now' : 'update')}
    />
  );

  // The gate sits above the layout's own SafeAreaProvider (src/App.js), so it brings its own:
  // without it SafeAreaView throws "No safe area value available" and the block never renders.
  if (blocked) {
    return (
      <SafeAreaProvider style={styles.root}>
        <BlockScreen update={update} styles={styles} palette={palette} onHelp={() => setHelpOpen(true)} />
        {help}
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider style={styles.root}>
      {showBanner && <Banner update={update} styles={styles} palette={palette} onHelp={() => setHelpOpen(true)} />}
      <View style={styles.content}>{children}</View>
      {help}
    </SafeAreaProvider>
  );
}
