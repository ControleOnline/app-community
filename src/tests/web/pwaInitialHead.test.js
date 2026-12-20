const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '../../../public/index.html'), 'utf8');
const inline = html.match(/<script>\s*\/\*\s*\n\s*\* Manifest in the initial document[\s\S]*?<\/script>/)[0].replace(/<\/?script>/g, '');

const run = saved => {
  const appended = [];
  const makeEl = tag => ({tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }});
  const theme = makeEl('meta');
  const sandbox = {
    window: {location: {host: 'erp.example.com'}, localStorage: {getItem: () => saved}},
    document: {
      createElement: makeEl,
      head: {appendChild: el => appended.push(el), querySelector: () => theme},
    },
  };
  vm.runInNewContext(inline, sandbox);
  return {appended, theme};
};

describe('manifest in the initial document (ui-common#244)', () => {
  it('re-applies the cached head of this host while parsing', () => {
    const {appended, theme} = run(JSON.stringify({
      host: 'erp.example.com', manifestUrl: 'https://api.example.com/pwa/manifest.webmanifest?domain=erp.example.com',
      touchIcon: 'https://api.example.com/i.png', shortName: 'Erp', themeColor: '#112233',
    }));
    expect(appended.map(el => el.attrs.rel || el.attrs.name)).toEqual(['manifest', 'apple-touch-icon', 'apple-mobile-web-app-title']);
    expect(appended[0].attrs.href).toContain('/pwa/manifest.webmanifest?domain=erp.example.com');
    expect(theme.attrs.content).toBe('#112233');
  });

  it('ignores a cache of another host, an empty cache or invalid JSON', () => {
    expect(run(JSON.stringify({host: 'other.com', manifestUrl: 'https://x/m'})).appended).toEqual([]);
    expect(run(null).appended).toEqual([]);
    expect(run('{bad').appended).toEqual([]);
  });
});
