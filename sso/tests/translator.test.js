import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {KEY_MAX_LENGTH, createTranslator} from '../src/i18n/translator.js';

const jsonResponse = (body, ok = true) => Promise.resolve({ok, json: () => Promise.resolve(body)});

test('loads the sso store anonymously with the App-Domain of the app', async () => {
  const calls = [];
  const translator = createTranslator({
    apiUrl: 'https://api.example/',
    appDomain: 'loja.example',
    fetchImpl: (url, init) => {
      calls.push([url, init]);
      return jsonResponse({
        member: [
          {store: 'sso', type: 'label', key: 'Entrar', translate: 'Acessar', language: {language: 'pt-br'}},
          {store: 'sso', type: 'label', key: 'Senha', translate: 'Password', language: {language: 'en'}},
          {store: 'sso', type: 'message', key: 'Você saiu do {app}', translate: 'Saiu do {app}', language: {language: 'pt-br'}},
        ],
      });
    },
  });
  assert.equal(await translator.load(), true);
  const [url, init] = calls[0];
  assert.match(url, /^https:\/\/api\.example\/translates\?/);
  assert.match(url, /store=sso/);
  assert.equal(init.headers['App-Domain'], 'loja.example');
  assert.equal(init.credentials, 'omit');
  assert.equal(translator.t('label', 'Entrar'), 'Acessar');
  // Other languages are ignored; the key is the pt-BR fallback.
  assert.equal(translator.t('label', 'Senha'), 'Senha');
  assert.equal(translator.t('message', 'Você saiu do {app}', {app: 'Manager'}), 'Saiu do Manager');
  assert.equal(translator.t('label', 'Sem linha {x}', {x: 1}), 'Sem linha 1');
});

test('never blocks the login when the catalog fails', async () => {
  const offline = createTranslator({fetchImpl: () => Promise.reject(new Error('offline'))});
  assert.equal(await offline.load(), false);
  assert.equal(offline.t('label', 'Entrar'), 'Entrar');
  const denied = createTranslator({fetchImpl: () => jsonResponse({}, false)});
  assert.equal(await denied.load(), false);
  assert.equal(denied.t('label', 'Entrar'), 'Entrar');
});

// Every text of the screens is a catalog key: no raw string reaches the DOM, and each key fits the
// translate.key column (varchar 64).
test('screen texts are translation keys that fit the key column', () => {
  const source = readFileSync(new URL('../src/ui/screens.js', import.meta.url), 'utf8');
  const keys = [...source.matchAll(/\b[LM]\('((?:[^'\\]|\\.)*)'/g)].map(match => match[1]);
  const catalog = source.slice(source.indexOf('const NOTICES'), source.indexOf('const alertBox'));
  const catalogKeys = [...catalog.matchAll(/(?:, |: )'([^']+)'/g)].map(match => match[1]);
  assert.ok(catalogKeys.length >= 11, `expected NOTICES/ERRORS keys, found ${catalogKeys.length}`);
  assert.ok(keys.length > 40, `expected the screens to use the translator, found ${keys.length} keys`);
  [...keys, ...catalogKeys].forEach(key => assert.ok(key.length <= KEY_MAX_LENGTH, `key over ${KEY_MAX_LENGTH} chars: ${key}`));
  assert.doesNotMatch(source, /\btext: '[^']*[a-zà-ú]{3}/, 'raw text literal in a text: prop');
  assert.doesNotMatch(source, /\btext: `(?!\$\{)/, 'raw template literal in a text: prop');
});
