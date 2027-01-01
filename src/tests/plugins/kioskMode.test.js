const {describe, expect, it} = global;

const fs = require('fs');
const path = require('path');

const withKioskMode = require('../../../withKioskMode');

const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const {ensureBootReceiver, readTemplate} = withKioskMode.__private__;

const actionsOf = receiver =>
  receiver['intent-filter'][0].action.map(item => item.$['android:name']);

// app-community#2504: after a Play self-update the PCP tablet screen stayed closed.
describe('withKioskMode boot receiver', () => {
  it('listens to boot and to the self-update of the app, once', () => {
    const application = {};

    ensureBootReceiver(application);
    ensureBootReceiver(application);

    expect(application.receiver).toHaveLength(1);
    expect(application.receiver[0].$['android:name']).toBe('.kiosk.KioskBootReceiver');
    expect(application.receiver[0].$['android:exported']).toBe('true');
    expect(actionsOf(application.receiver[0])).toEqual([
      'android.intent.action.BOOT_COMPLETED',
      'android.intent.action.LOCKED_BOOT_COMPLETED',
      'android.intent.action.MY_PACKAGE_REPLACED',
    ]);
  });

  it('adds the self-update action to a receiver from an older prebuild', () => {
    const application = {
      receiver: [
        {
          $: {'android:name': '.kiosk.KioskBootReceiver'},
          'intent-filter': [
            {
              action: [
                {$: {'android:name': 'android.intent.action.BOOT_COMPLETED'}},
                {$: {'android:name': 'android.intent.action.LOCKED_BOOT_COMPLETED'}},
              ],
            },
          ],
        },
      ],
    };

    ensureBootReceiver(application);

    expect(application.receiver).toHaveLength(1);
    expect(actionsOf(application.receiver[0])).toContain(
      'android.intent.action.MY_PACKAGE_REPLACED',
    );
  });
});

describe('KioskBootReceiver relaunch after self-update', () => {
  const receiver = readTemplate('KioskBootReceiver.kt.template', 'br.com.example.ppc');
  const kioskModule = read('plugins/kiosk-mode/templates/KioskModeModule.kt.template');
  const launcherModule = read('plugins/launcher-mode/templates/LauncherModeModule.kt.template');

  it('relaunches on MY_PACKAGE_REPLACED only for dedicated screens', () => {
    expect(receiver).toContain('package br.com.example.ppc.kiosk');
    expect(receiver).toMatch(
      /Intent\.ACTION_MY_PACKAGE_REPLACED ->\s*\n\s*if \(KioskRelaunch\.isDedicatedScreen\(context\)\)/,
    );
  });

  it('treats kiosk mode, launcher mode or an own DISPLAY registration as dedicated screen', () => {
    const gate = receiver.slice(
      receiver.indexOf('fun isDedicatedScreen'),
      receiver.indexOf('fun canStartFromBackground'),
    );

    expect(gate).toContain('KIOSK_ENABLED_KEY');
    expect(gate).toContain('LAUNCHER_ENABLED_KEY');
    expect(gate).toContain('hasDisplayRegistration(context)');
    // Registrations of other apps of the phone (leader) must not reopen this one.
    expect(gate).toContain('registration.optString("packageName").trim() == context.packageName');
    expect(gate).toContain('"deviceType"');
    expect(receiver).toContain('private const val DISPLAY_DEVICE_TYPE = "DISPLAY"');
    expect(receiver).toContain('"controleonline-background-runtime"');
  });

  it('persists the kiosk and launcher modes where the receiver reads them', () => {
    expect(receiver).toContain('const val PREFERENCES_NAME = "controleonline-kiosk-mode"');
    expect(receiver).toContain('const val KIOSK_ENABLED_KEY = "kioskEnabled"');
    expect(receiver).toContain('const val LAUNCHER_ENABLED_KEY = "launcherEnabled"');
    expect(kioskModule).toContain(
      'KioskRelaunch.setModeEnabled(reactApplicationContext, KioskRelaunch.KIOSK_ENABLED_KEY, enabled)',
    );
    expect(launcherModule).toContain('.getSharedPreferences("controleonline-kiosk-mode", Context.MODE_PRIVATE)');
    expect(launcherModule).toContain('.putBoolean("launcherEnabled", enabled)');
  });

  it('falls back to a tap-to-reopen notification when Android blocks the background start', () => {
    const relaunch = receiver.slice(
      receiver.indexOf('private fun relaunchAfterUpdate'),
      receiver.indexOf('internal object KioskRelaunch'),
    );
    const exemptions = receiver.slice(
      receiver.indexOf('fun canStartFromBackground'),
      receiver.indexOf('private fun isDefaultHome'),
    );

    expect(relaunch).toContain('launchApp(context)');
    expect(relaunch).toContain('!started || !KioskRelaunch.canStartFromBackground(context)');
    expect(relaunch).toContain('KioskRelaunch.showRelaunchPrompt(context)');
    expect(exemptions).toContain('Build.VERSION_CODES.Q');
    expect(exemptions).toContain('isDefaultHome(context)');
    expect(exemptions).toContain('Settings.canDrawOverlays(context)');
    expect(exemptions).toContain('isDeviceOwner(context)');
    expect(receiver).toContain('PendingIntent.FLAG_IMMUTABLE');
    expect(kioskModule).toContain('KioskRelaunch.cancelRelaunchPrompt(reactApplicationContext)');
  });

  it('does not request the Play-restricted full-screen intent permission', () => {
    expect(receiver).not.toContain('setFullScreenIntent');
    expect(read('withKioskMode.js')).not.toContain('USE_FULL_SCREEN_INTENT');
  });
});
