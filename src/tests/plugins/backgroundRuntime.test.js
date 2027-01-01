const {describe, expect, it} = global;

const fs = require('fs');
const path = require('path');

const withBackgroundRuntime = require('../../../withBackgroundRuntime');

const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const TEMPLATES = 'plugins/background-runtime/templates';

const {
  ensureBootReceiver,
  ensureFirebaseMessagingDependency,
  ensurePermission,
  ensurePrintWakeService,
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

// app-community#2504: the WebSocket server is gone for good. A registration persisted by an older
// build (TTL 7 days) or sent by another app still carried a socketUrl, and the service reconnected to it
// every 3 s (the backoff reset on each attempt): 20 GET / per minute on api.controleonline.com.
describe('background runtime without any WebSocket', () => {
  const service = read(`${TEMPLATES}/BackgroundRuntimeService.kt.template`);
  const realtime = read(`${TEMPLATES}/BackgroundRuntimeFirebaseRealtime.kt.template`);

  it('has no websocket client, identify, reconnect or backoff left', () => {
    for (const code of [
      'okhttp3.WebSocket',
      'newWebSocket',
      'WebSocketListener',
      'buildIdentifyPayload',
      'openSocketConnection',
      'connectSocket(',
      'scheduleSocketReconnect',
      'reconnectAttempt',
      'reconnectJob',
      'pingInterval',
      'hasSocket()',
      'isSocketCapable',
    ]) {
      expect(service).not.toContain(code);
    }
    expect(realtime).not.toContain('socketUrl');
  });

  it('drops any socketUrl persisted by an older build or another app', () => {
    // Only comments may still name it: no field, no read, no write.
    expect(service).not.toMatch(/val socketUrl|socketUrl =|"socketUrl"/);
    const registration = service.slice(
      service.indexOf('internal data class RuntimeRegistration('),
      service.indexOf('internal data class RuntimeSocketState('),
    );
    expect(registration).not.toMatch(/json\.opt\("socketUrl"\)/);
    expect(registration).not.toContain('.put("socketUrl"');
  });

  it('reports Firebase as the only transport to the JS side', () => {
    expect(service).toContain('val transport: String = "firebase",');
    expect(service).not.toContain('transport = "websocket"');
  });
});

describe('Firebase wake-up for printing (app-community#2339)', () => {
  const wake = read(`${TEMPLATES}/BackgroundRuntimePrintWakeService.kt.template`);
  const service = read(`${TEMPLATES}/BackgroundRuntimeService.kt.template`);

  it('declares the wake-up service once, above expo-notifications priority', () => {
    const application = {};
    ensurePrintWakeService(application);
    ensurePrintWakeService(application);

    expect(application.service).toHaveLength(1);
    expect(application.service[0].$['android:name']).toBe('.background.BackgroundRuntimePrintWakeService');
    expect(application.service[0].$['android:exported']).toBe('false');
    expect(application.service[0]['intent-filter'][0]).toEqual({
      $: {'android:priority': '0'},
      action: [{$: {'android:name': 'com.google.firebase.MESSAGING_EVENT'}}],
    });
  });

  it('adds firebase-messaging to the app once', () => {
    const gradle = 'android {\n}\ndependencies {\n    implementation("x")\n}\n';
    const once = ensureFirebaseMessagingDependency(gradle);
    expect(once).toContain('implementation("com.google.firebase:firebase-messaging:24.0.1")');
    expect(ensureFirebaseMessagingDependency(once)).toBe(once);
  });

  it('starts the runtime on print-spool and hands every other message to expo-notifications', () => {
    expect(wake).toContain('class BackgroundRuntimePrintWakeService : ExpoFirebaseMessagingService()');
    expect(wake).toContain('const val PRINT_SPOOL_TYPE = "print-spool"');
    expect(wake).toContain('BackgroundRuntimeService.start(applicationContext, pollSpoolsNow = true)');
    expect(wake).toContain('super.onMessageReceived(remoteMessage)');
  });

  it('tells the JS side the APK can be woken for printing', () => {
    expect(read(`${TEMPLATES}/BackgroundRuntimeModule.kt.template`)).toContain('"printWake" to true');
  });

  it('polls the print queue right after a wake-up', () => {
    expect(service).toContain('intent.putExtra(EXTRA_POLL_SPOOLS_NOW, true)');
    expect(service).toContain('pollRegistrationSpools(registration)');
  });

  // app-community#2434 (Kim 29/12): the print queue follows the Firebase events, no 10 s polling.
  it('drains the print queue on FCM print-spool and on print events, not on a timer', () => {
    expect(service).not.toContain('SPOOL_POLL_INTERVAL_MS');
    expect(service).toContain('@Volatile private var spoolDrainRequests = Channel<Unit>(Channel.CONFLATED)');
    const startCommand = service.slice(service.indexOf('override fun onStartCommand'), service.indexOf('override fun onDestroy'));
    expect(startCommand).toContain('if (pollSpoolsNow) {\n        requestSpoolDrain()');
    expect(service).toContain('if (registration.isPrintCapable() && (store == "print" || action == "print")) {\n      requestSpoolDrain()');
  });

  it('keeps draining while a round printed something and stops when the queue is empty', () => {
    const drain = service.slice(service.indexOf('private suspend fun drainSpoolQueues'), service.indexOf('private fun scheduleFailedSpoolRetry'));
    expect(drain).toContain('pollRegistrationSpools(registration)');
    expect(drain).toContain('if (!shouldContinueSpoolDrain(round, rounds)) {');
    expect(service).toContain('round.printed > 0 && rounds < maxRounds');
    expect(service).toContain('return SpoolRoundResult(printed = printedCount, failed = failedCount)');
  });

  it('keeps only a slow safety reconciliation and bounded retries', () => {
    expect(service).toContain('private const val SPOOL_RECONCILE_INTERVAL_MS = 5L * 60L * 1000L');
    expect(service).toContain('private const val SPOOL_RECONCILE_MIN_GAP_MS = 60_000L');
    expect(service).toContain('private const val FAILED_SPOOL_MAX_RETRIES = 3');
    const watchdog = service.slice(service.indexOf('private fun ensureSpoolPollWatchdog'));
    expect(watchdog).toContain('isSpoolReconcileDue(lastSpoolDrainRequestAt, System.currentTimeMillis())');
  });

  it('keeps the finite REST timeouts of #2425', () => {
    expect(service).toContain('private const val REST_READ_TIMEOUT_MS = 20000L');
    expect(service).toContain('private const val REST_CALL_TIMEOUT_MS = 30000L');
    expect(service).toContain('.callTimeout(REST_CALL_TIMEOUT_MS, TimeUnit.MILLISECONDS)');
  });

  it('reserves the spool on the server before printing and skips it on 409 (app-community#2360)', () => {
    const service = read(`${TEMPLATES}/BackgroundRuntimeService.kt.template`);
    expect(service).toContain('"spools/$spoolId/claim"');
    expect(service).toContain('"spools/$spoolId/release"');
    expect(service).toContain('httpCode == 409 -> SpoolClaimOutcome.TAKEN');
    expect(service).toContain('httpCode == 404 || httpCode == 405 -> SpoolClaimOutcome.LEGACY');
    expect(service).toContain('SpoolClaimOutcome.TAKEN -> return@forEach');
    // claim comes before the print call in the polling loop
    const loop = service.slice(service.indexOf('private suspend fun pollRegistrationSpools'));
    expect(loop.indexOf('claimSpool(registration, spoolId)')).toBeGreaterThan(-1);
    expect(loop.indexOf('claimSpool(registration, spoolId)')).toBeLessThan(
      loop.indexOf('printSpool(registration, spoolData)'),
    );
  });
});

// app-community#2393: the Android runtime also reads the Firebase Realtime Database inbox.
describe('background runtime Firebase inbox', () => {
  const service = read(`${TEMPLATES}/BackgroundRuntimeService.kt.template`);
  const realtime = read(`${TEMPLATES}/BackgroundRuntimeFirebaseRealtime.kt.template`);
  const {firebaseMessagingValues} = withBackgroundRuntime.__private__;

  it('adds the auth and database libraries once', () => {
    const gradle = ensureFirebaseMessagingDependency(
      ensureFirebaseMessagingDependency('dependencies {\n}\n'),
    );
    for (const artifact of ['firebase-messaging', 'firebase-auth', 'firebase-database']) {
      expect(gradle.split(`com.google.firebase:${artifact}:`)).toHaveLength(2);
    }
  });

  it('writes only safe public values and stays off without them', () => {
    expect(firebaseMessagingValues({})).toEqual({
      __FIREBASE_MESSAGING_API_KEY__: '',
      __FIREBASE_MESSAGING_APP_ID__: '',
      __FIREBASE_MESSAGING_PROJECT_ID__: 'controleonline-messaging',
    });
    expect(
      firebaseMessagingValues({EXPO_PUBLIC_FIREBASE_MESSAGING_API_KEY: 'ab"$\\c'})
        .__FIREBASE_MESSAGING_API_KEY__,
    ).toBe('abc');
    expect(realtime).toContain('MESSAGING_API_KEY.isNotEmpty() && MESSAGING_APP_ID.isNotEmpty()');
    expect(realtime).toMatch(/if \(!isConfigured\) \{[\s\S]*?Log\.w\(LOG_TAG, [\s\S]*?publish\(FirebaseRealtimeState\("unavailable"[\s\S]*?return\s*\}/);
  });

  it('handles inbox items and removes them', () => {
    expect(read('withBackgroundRuntime.js')).toContain(
      "readTemplate('BackgroundRuntimeFirebaseRealtime.kt.template', packageName)",
    );
    expect(service).toContain('firebaseRealtime.sync(desiredOwner)');
    expect(realtime).toContain('snapshot.ref.removeValue()');
  });

  // QA rejection: items already in the inbox when the listener attaches must not replay alerts.
  it('removes inbox items older than the dedupe window without handling them', () => {
    expect(realtime).toContain(
      'createdAt == null || serverNow - createdAt > DEDUPE_WINDOW_MS',
    );
    expect(realtime).toContain('.info/serverTimeOffset');
    const handler = realtime.slice(
      realtime.indexOf('override fun onChildAdded'),
      realtime.indexOf('override fun onChildChanged'),
    );
    const staleCheck = handler.indexOf('!shouldHandleInboxItem(live, createdAt, serverNow)');
    expect(staleCheck).toBeGreaterThan(-1);
    expect(handler.indexOf('onPayload(registration, it)')).toBeGreaterThan(staleCheck);
    expect(handler.indexOf('snapshot.ref.removeValue()')).toBeGreaterThan(
      handler.indexOf('onPayload(registration, it)'),
    );
    expect(handler).toContain('Log.i(LOG_TAG, "inbox item discarded as stale")');
    expect(handler).not.toMatch(/Log\.[a-z]\([^)]*payload/);
  });

  // app-community#2504: an order event pushed while the listener is attached was removed as stale (no
  // createdAt, or the tablet clock off) and never reached JS: Separação/Display waited for the 5 min reload.
  it('applies the stale rule only to the backlog: live items are always handled', () => {
    expect(realtime).toContain(
      'internal fun shouldHandleInboxItem(live: Boolean, createdAt: Long?, serverNow: Long): Boolean =\n  live || !isStaleInboxItem(createdAt, serverNow)',
    );
    const listen = realtime.slice(
      realtime.indexOf('private suspend fun listen('),
      realtime.indexOf('private fun restartLater('),
    );
    const flag = listen.indexOf('val backlogLoaded = AtomicBoolean(false)');
    const childAdded = listen.indexOf('override fun onChildAdded');
    const readLive = listen.indexOf('val live = backlogLoaded.get()');
    const executor = listen.indexOf('executor.execute {', childAdded);
    expect(flag).toBeGreaterThan(-1);
    expect(flag).toBeLessThan(childAdded);
    // read on the Firebase thread, in event order, not later on the executor
    expect(readLive).toBeGreaterThan(childAdded);
    expect(readLive).toBeLessThan(executor);
    const attach = listen.indexOf('reference.addChildEventListener(children)');
    const backlogEnd = listen.indexOf('reference.addListenerForSingleValueEvent(');
    expect(backlogEnd).toBeGreaterThan(attach);
    expect(listen.slice(backlogEnd)).toMatch(/override fun onDataChange\(snapshot: DataSnapshot\) \{\s*backlogLoaded\.set\(true\)/);
  });

  it('forwards every handled inbox payload to the JS local event stream', () => {
    const inbox = service.slice(
      service.indexOf('private fun handleRealtimeInboxPayload'),
      service.indexOf('private fun collectSocketEventSummary'),
    );
    expect(inbox).toContain('processEvent(current, event)');
    expect(inbox).not.toContain('hasSocket');
    expect(inbox.indexOf('broadcastLocalPayload(normalizedPayload)')).toBeGreaterThan(
      inbox.lastIndexOf('processEvent(current, event)'),
    );
    // processEvent only notifies and drains the print queue: order events are not filtered out there.
    const process = service.slice(service.indexOf('private fun processEvent('), service.indexOf('private fun playAlertSound('));
    expect(process).not.toMatch(/\breturn\b/);
  });
});

// app-community#2436, #2504: the production WebSocket is switched off; the realtime owner runs on the
// Firebase inbox alone.
describe('background runtime Firebase-only mode (WebSocket shutdown)', () => {
  const service = read(`${TEMPLATES}/BackgroundRuntimeService.kt.template`);
  const realtime = read(`${TEMPLATES}/BackgroundRuntimeFirebaseRealtime.kt.template`);
  const between = (text, start, end) => text.slice(text.indexOf(start), text.indexOf(end, text.indexOf(start)));

  it('a registration with api, token and device can own the realtime connection', () => {
    const capable = between(service, 'fun isRealtimeCapable(): Boolean', 'fun isPrintCapable()');
    expect(capable).toContain('apiBaseUrl.isNotEmpty() &&');
    expect(capable).toContain('token.isNotEmpty()');
    expect(capable).toContain('deviceId.isNotEmpty()');
    const owner = between(service, 'internal fun selectSocketOwnerRegistrationCandidate', '.sortedWith(');
    expect(owner).toContain('.filter { it.isRealtimeCapable() }');
  });

  it('starts Firebase for the owner and reports its state, nothing else', () => {
    const sync = between(service, 'private fun syncSocketConnection()', 'private fun realtimeOwner');
    expect(sync).toContain('?.takeIf { it.isRealtimeCapable() }');
    expect(sync).toContain('runCatching { firebaseRealtime.sync(desiredOwner) }');
    expect(sync).toContain('firebaseOnlySocketState(current, firebase, desiredOwner)');
    expect(sync).toContain('firebaseRealtime.stop()');
  });

  it('reports the Firebase connectivity to the JS side', () => {
    expect(service).toContain('.put("transport", transport)');
    expect(service).toContain('.put("firebaseStatus", firebaseStatus)');
    const mapping = between(service, 'internal fun firebaseOnlySocketState(', 'internal data class LocalEventClient');
    expect(mapping).toContain('transport = "firebase"');
    expect(mapping).toContain('connected = firebase.connected');
    expect(mapping).toContain('status = firebase.status');
    expect(service).toContain('::handleFirebaseState,');
    const handler = between(service, 'private fun handleFirebaseState', 'private fun handleRealtimeInboxPayload');
    expect(handler).toContain('firebaseOnlySocketState(current, state, owner)');
    expect(handler).toContain('current.copy(firebaseStatus = state.status)');
    expect(handler).toContain('if (state.connected) {\n      requestSpoolReconcile()');
    expect(realtime).toContain('database.getReference(".info/connected")');
    expect(realtime).toContain('publish(FirebaseRealtimeState(if (online) "connected" else "disconnected"))');
  });

  it('delivers every inbox event, print included, and drops inbox replays', () => {
    const inbox = between(service, 'private fun handleRealtimeInboxPayload', 'private fun collectSocketEventSummary');
    expect(inbox).toContain('messageDeduper.seen(normalizedPayload)');
    expect(inbox).toContain('processEvent(current, event)');
    expect(service).toContain('if (registration.isPrintCapable() && (store == "print" || action == "print")) {\n      requestSpoolDrain()');
  });

  it('degrades with logs, never a crash, when Firebase is missing or refused', () => {
    const session = between(realtime, 'private suspend fun CoroutineScope.keepSession', 'private fun fetchSession');
    expect(session).toContain('} catch (error: Exception) {');
    expect(session).toContain('Log.w(LOG_TAG, "Firebase inbox session failed: ${error.javaClass.simpleName}")');
    expect(session).toContain('publish(FirebaseRealtimeState("reconnecting", error.javaClass.simpleName))');
    expect(session).toContain('publish(FirebaseRealtimeState("unavailable", "disabled for this device"))');
    expect(realtime).toContain('runCatching { executor.execute { runCatching { onStateChange(next) } } }');
    expect(service).toContain('runCatching { firebaseRealtime.sync(desiredOwner) }');
  });
});
