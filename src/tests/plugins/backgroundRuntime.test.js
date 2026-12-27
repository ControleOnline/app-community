const {describe, expect, it} = global;

const fs = require('fs');
const path = require('path');

const withBackgroundRuntime = require('../../../withBackgroundRuntime');

const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const TEMPLATES = 'plugins/background-runtime/templates';

const {
  ensureBootReceiver,
  ensurePermission,
} = withBackgroundRuntime.__private__;

describe('withBackgroundRuntime helpers', () => {
  it('adds the boot receiver once with boot and package replacement hooks', () => {
    const application = {};

    ensureBootReceiver(application);
    ensureBootReceiver(application);

    expect(application.receiver).toHaveLength(1);
    expect(application.receiver[0].$['android:name']).toBe(
      '.background.BackgroundRuntimeBootReceiver',
    );
    expect(application.receiver[0].$['android:enabled']).toBe('true');
    expect(application.receiver[0].$['android:exported']).toBe('true');
    expect(application.receiver[0]['intent-filter'][0].action).toEqual([
      {
        $: {'android:name': 'android.intent.action.BOOT_COMPLETED'},
      },
      {
        $: {'android:name': 'android.intent.action.MY_PACKAGE_REPLACED'},
      },
    ]);
  });

  it('adds the boot permission once', () => {
    const manifest = {manifest: {}};

    ensurePermission(manifest, 'android.permission.RECEIVE_BOOT_COMPLETED');
    ensurePermission(manifest, 'android.permission.RECEIVE_BOOT_COMPLETED');

    expect(manifest.manifest['uses-permission']).toHaveLength(1);
    expect(manifest.manifest['uses-permission'][0].$['android:name']).toBe(
      'android.permission.RECEIVE_BOOT_COMPLETED',
    );
  });
});

// app-community#2129: the leader hands every app on the phone one phoneId.
// The logic itself runs on the JVM: node scripts/tests/background-runtime-jvm.cjs.
describe('background runtime phoneId', () => {
  const service = read(`${TEMPLATES}/BackgroundRuntimeService.kt.template`);
  const module_ = read(`${TEMPLATES}/BackgroundRuntimeModule.kt.template`);
  const phoneId = read(`${TEMPLATES}/BackgroundRuntimePhoneId.kt.template`);

  it('copies the phoneId source into the Android project', () => {
    expect(read('withBackgroundRuntime.js')).toContain(
      "readTemplate('BackgroundRuntimePhoneId.kt.template', packageName)",
    );
    expect(phoneId).toContain('package __PACKAGE__.background');
    expect(phoneId).toContain('internal object RuntimePhoneId');
  });

  it('answers phone-id with one JSON line and keeps ok for the other messages', () => {
    expect(service).toMatch(/"phone-id" -> \{[\s\S]*?RuntimePhoneId\.reply\(leaderPhoneId\(/);
    expect(service).toMatch(/"register" -> \{[\s\S]*?leaderPhoneId\(registration\.phoneId\)/);
    expect(service).toMatch(/writer\.write\("ok"\)/);
    // Only phone-id skips the runtime refresh.
    expect(service).toMatch(/if \(refresh\) \{\s*refreshRuntime\(\)/);
  });

  it('the app asks the leader off the module thread and falls back to its own id', () => {
    expect(module_).toMatch(/@ReactMethod\s+fun getPhoneId\(promise: Promise\)/);
    expect(module_).toContain('Thread {');
    expect(module_).toContain('BackgroundRuntimeLeaderBridge.queryPhoneId(own)');
    expect(module_).toContain('promise.resolve((leader ?: own).ifEmpty { null })');
    expect(module_).toContain('phoneId = BackgroundRuntimePhoneIdStore.loadOrCreate(reactApplicationContext)');
  });

  it('an older leader answer is no phoneId and the registration carries it', () => {
    expect(service).toContain('return RuntimePhoneId.parseReply(line).ifEmpty { null }');
    expect(service).toContain('.put("phoneId", phoneId)');
    expect(service).toContain('phoneId = RuntimePhoneId.normalize(json.opt("phoneId"))');
  });
});

// ui-ppc#144: the native socket has no Origin, so identify names the tenant (app domain);
// otherwise prints queued in other tenants (Empório Jagunços) never reach the tablet.
describe('background runtime websocket identify', () => {
  const service = read(`${TEMPLATES}/BackgroundRuntimeService.kt.template`);

  it('sends the app domain with the identify message when it is known', () => {
    expect(service).toMatch(/internal fun buildIdentifyPayload\(registration: RuntimeRegistration\): JSONObject \{[\s\S]*?\.put\("command", "identify"\)[\s\S]*?\.put\("device", registration\.deviceId\)[\s\S]*?if \(domain\.isNotEmpty\(\)\) \{\s*payload\.put\("domain", domain\)/);
  });

  it('both socket paths identify through the same payload', () => {
    expect(service.match(/webSocket\.send\(buildIdentifyPayload\(registration\)\.toString\(\)\)/g)).toHaveLength(2);
    expect(service).not.toMatch(/JSONObject\(\)\s*\.put\("command", "identify"\)\s*\.put\("device", registration\.deviceId\)\s*webSocket\.send/);
  });
});
