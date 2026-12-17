const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '../../../public/firebase-messaging-sw.js'), 'utf8');

const load = windows => {
  const listeners = {};
  const showNotification = jest.fn(() => Promise.resolve());
  const self = {
    addEventListener: (type, listener) => {(listeners[type] ||= []).push(listener);},
    skipWaiting: () => {},
    location: {origin: 'https://app.example.com'},
    registration: {showNotification},
    clients: {matchAll: () => Promise.resolve(windows), claim: () => {}},
  };
  vm.runInNewContext(source, {self, importScripts: () => {}, URL, firebase: {initializeApp: () => {}, messaging: () => {}}});
  const push = async payload => {
    let pending;
    listeners.push[0]({data: {json: () => payload}, waitUntil: promise => {pending = promise;}});
    await pending;
  };
  return {push, showNotification};
};

const message = {
  notification: {title: 'Novo contato', body: 'Olá', tag: 'ticket-1'},
  data: {ticket: '1'},
  fcmOptions: {link: 'https://app.example.com/ia'},
};

describe('firebase-messaging-sw', () => {
  it('shows the alert when a tab of the app is visible, which the SDK does not', async () => {
    const {push, showNotification} = load([{visibilityState: 'visible', url: 'https://app.example.com/'}]);
    await push(message);
    expect(showNotification).toHaveBeenCalledTimes(1);
    const [title, options] = showNotification.mock.calls[0];
    expect(title).toBe('Novo contato');
    expect(options.body).toBe('Olá');
    expect(options.tag).toBe('ticket-1');
    expect(options.data.link).toBe('https://app.example.com/ia');
  });

  it.each([[[]], [[{visibilityState: 'hidden', url: 'https://app.example.com/'}]]])(
    'leaves the alert to the SDK without a visible tab', async windows => {
      const {push, showNotification} = load(windows);
      await push(message);
      expect(showNotification).not.toHaveBeenCalled();
    });

  it('ignores messages without a notification', async () => {
    const {push, showNotification} = load([{visibilityState: 'visible', url: 'https://app.example.com/'}]);
    await push({data: {ticket: '1'}});
    expect(showNotification).not.toHaveBeenCalled();
  });
});
