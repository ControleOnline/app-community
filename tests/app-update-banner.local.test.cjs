const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '../src/appUpdate', f), 'utf8');

// app-community#2355: the update notice must be an opaque strip in the layout flow, never an overlay.
test('update banner is in the layout flow with a solid background', () => {
  const styles = read('AppUpdateGate.styles.js');
  const gate = read('AppUpdateGate.js');
  const layer = styles.match(/bannerLayer:\s*\{[^}]*\}/)[0];
  assert.doesNotMatch(layer, /position:\s*'absolute'/);
  assert.doesNotMatch(layer, /zIndex/);
  assert.match(layer, /backgroundColor:\s*palette\.card/);
  assert.match(gate, /solidTint\(tone, palette\.card, 10\)/);
  assert.doesNotMatch(gate, /backgroundColor:\s*tint\(/);
  assert.ok(gate.indexOf('<Banner') < gate.indexOf('{children}'), 'banner renders before (above) the content');
  assert.match(gate, /styles\.content/);
});
