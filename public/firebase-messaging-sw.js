/*
 * Single service worker of the web app (app-community#1766, #1899), registered at "/" by
 * src/web/pwa.js and by the web push of ui-common (utils/webPush.js, same Firebase web config).
 * - Push: with MANAGER/CRM closed, messages arrive through Firebase Cloud Messaging and are shown
 *   here. Notifications sent by the API carry webpush.fcm_options.link (opened on click by the SDK)
 *   and a tag that replaces the alert the open tab already showed.
 * - Offline shell, caches and the controlled update ("Atualizar" posts SKIP_WAITING) live in
 *   /pwa-sw.js (app-community#2107). Without that file (a partial upload) the worker keeps the old
 *   push-only behaviour, so push never depends on the cache layer.
 */
try {
  importScripts('/pwa-sw.js');
} catch (error) {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
}

importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

// Public identifiers of the Firebase web app; they are not secrets.
firebase.initializeApp({
  apiKey: 'AIzaSyBLe2w7eQ5yA-5N6EHmtF2ohNAZplQIO3w',
  authDomain: 'controle-online.firebaseapp.com',
  projectId: 'controle-online',
  storageBucket: 'controle-online.firebasestorage.app',
  messagingSenderId: '576180805339',
  appId: '1:576180805339:web:ef2ab99a7b88b172a136fe',
});

// The SDK shows nothing while any tab of the app is visible (it only posts the message to the page),
// so whoever works with the app open never saw an alert. This listener covers exactly that case; the
// check is the same one of the SDK, so a message is never shown twice.
self.addEventListener('push', event => {
  let payload = null;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  const message = payload?.notification;
  if (!message?.title) return;
  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(windows => {
      const visible = windows.some(client => client.visibilityState === 'visible' && !client.url.startsWith('chrome-extension://'));
      if (!visible) return undefined;
      const {title, ...options} = message;
      const link = payload.fcmOptions?.link || message.click_action || '/';
      return self.registration.showNotification(title, {...options, data: {...payload.data, link}});
    }),
  );
});

// Messages with a "notification" block are displayed by the SDK itself (title, body, link on click).
firebase.messaging();

// Clicks on notifications the SDK did not handle (it stops propagation for its own): focus an open
// window of the app, or open the link of the notification (default: the app root).
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = new URL(data.link || data.url || '/', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(windows => {
      const open = windows.find(client => new URL(client.url).origin === target.origin);
      if (open) {
        return open.focus().then(client => (target.pathname !== '/' && client?.navigate ? client.navigate(target.href) : client));
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
