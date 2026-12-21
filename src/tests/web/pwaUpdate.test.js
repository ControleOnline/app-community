/**
 * Controlled update and connectivity state (src/web/pwaUpdate.js, app-community#2107).
 */
const {UPDATE_CHECK_INTERVAL_MS, createPwaUpdateStore} = require('../../web/pwaUpdate');

const emitter = () => {
  const handlers = {};
  return {
    addEventListener: (name, handler) => {
      (handlers[name] = handlers[name] || []).push(handler);
    },
    fire: (name, value) => (handlers[name] || []).forEach(handler => handler(value)),
  };
};

const fakeWindow = ({controller = true, flag} = {}) => {
  const win = emitter();
  const serviceWorker = {...emitter(), controller: controller ? {} : null};
  win.navigator = {onLine: true, serviceWorker};
  win.location = {href: 'https://app.example.com/orders?x=1', replace: jest.fn(), reload: jest.fn()};
  win.setTimeout = jest.fn();
  if (flag) win.__coPwaUpdate = flag;
  return win;
};

const fakeRegistration = ({waiting = null} = {}) => ({
  ...emitter(),
  waiting,
  installing: null,
  update: jest.fn(() => Promise.resolve()),
});

describe('PWA update store (#2107)', () => {
  it('announces a waiting worker only when a previous worker controls the page', () => {
    const waiting = {postMessage: jest.fn()};
    const withController = createPwaUpdateStore(fakeWindow());
    withController.track(fakeRegistration({waiting}));
    expect(withController.getState().updateAvailable).toBe(true);

    const firstInstall = createPwaUpdateStore(fakeWindow({controller: false}));
    firstInstall.track(fakeRegistration({waiting}));
    expect(firstInstall.getState().updateAvailable).toBe(false);
  });

  it('announces a worker that finishes installing later', () => {
    const store = createPwaUpdateStore(fakeWindow());
    const registration = fakeRegistration();
    store.track(registration);
    const installing = {...emitter(), state: 'installing'};
    registration.installing = installing;
    registration.fire('updatefound');
    installing.state = 'installed';
    installing.fire('statechange');
    expect(store.getState().updateAvailable).toBe(true);
  });

  it('picks up the new-bundle signal of index.html (flag and event)', () => {
    expect(createPwaUpdateStore(fakeWindow({flag: {source: 'bundle'}})).getState().updateAvailable).toBe(true);
    const win = fakeWindow();
    const store = createPwaUpdateStore(win);
    const listener = jest.fn();
    store.subscribe(listener);
    win.fire('co-pwa-update');
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({updateAvailable: true}));
  });

  it('activates the waiting worker on "Atualizar" and reloads once when it takes control', () => {
    const win = fakeWindow();
    const waiting = {postMessage: jest.fn()};
    const store = createPwaUpdateStore(win, {now: () => 42});
    store.track(fakeRegistration({waiting}));
    expect(win.location.replace).not.toHaveBeenCalled(); // never reloads by itself

    expect(store.applyUpdate()).toBe('worker');
    expect(waiting.postMessage).toHaveBeenCalledWith({type: 'SKIP_WAITING'});
    expect(store.getState().updating).toBe(true);
    win.navigator.serviceWorker.fire('controllerchange');
    win.navigator.serviceWorker.fire('controllerchange');
    expect(win.location.replace).toHaveBeenCalledTimes(1);
    expect(win.location.replace).toHaveBeenCalledWith('https://app.example.com/orders?x=1&_r=42');
  });

  it('reloads with a cache-busting query for a new bundle without a waiting worker', () => {
    const win = fakeWindow({flag: {source: 'bundle'}});
    const store = createPwaUpdateStore(win, {now: () => 7});
    expect(store.applyUpdate()).toBe('reload');
    expect(win.location.replace).toHaveBeenCalledWith('https://app.example.com/orders?x=1&_r=7');
  });

  it('tracks online/offline and throttles update checks', () => {
    let clock = UPDATE_CHECK_INTERVAL_MS;
    const win = fakeWindow();
    const store = createPwaUpdateStore(win, {now: () => clock});
    win.fire('offline');
    expect(store.getState().online).toBe(false);
    win.fire('online');
    expect(store.getState().online).toBe(true);

    const registration = fakeRegistration();
    store.track(registration);
    expect(store.checkForUpdate()).toBe(true);
    expect(store.checkForUpdate()).toBe(false);
    clock += UPDATE_CHECK_INTERVAL_MS;
    expect(store.checkForUpdate()).toBe(true);
    expect(registration.update).toHaveBeenCalledTimes(2);
  });
});
