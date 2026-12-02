/*
 * Service worker of the browser push (app-community#1766): with MANAGER/CRM closed, request messages
 * arrive through Firebase Cloud Messaging and are shown here. The page registers it and stores the
 * browser token on the device (ui-common utils/webPush.js, same Firebase web config).
 * Notifications sent by the API carry webpush.fcm_options.link (the request) and a tag that replaces
 * the alert the open tab already showed.
 */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyBLe2w7eQ5yA-5N6EHmtF2ohNAZplQIO3w',
  authDomain: 'controle-online.firebaseapp.com',
  projectId: 'controle-online',
  storageBucket: 'controle-online.firebasestorage.app',
  messagingSenderId: '576180805339',
  appId: '1:576180805339:web:ef2ab99a7b88b172a136fe',
});

// Messages with a "notification" block are displayed by the SDK itself (title, body, link on click).
firebase.messaging();
