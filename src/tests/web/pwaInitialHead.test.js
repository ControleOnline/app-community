const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '../../../public/index.html'), 'utf8');
const inline = html.match(/<script>\s*\/\*\s*\n\s*\* Branded manifest in the initial document[\s\S]*?<\/script>/)[0].replace(/<\/?script>/g, '');

// The static head of public/index.html (app-community#2107): the script only updates these tags.
const run = saved => {
  const makeEl = () => ({attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }});
  const tags = {
    'link[rel="manifest"]': makeEl(),
    'link[rel="apple-touch-icon"]': makeEl(),
    'meta[name="apple-mobile-web-app-title"]': makeEl(),
    'meta[name="theme-color"]': makeEl(),
  };
  const appended = [];
  const sandbox = {
    window: {location: {host: 'erp.example.com'}, localStorage: {getItem: () => saved}},
    document: {
      createElement: makeEl,
      head: {appendChild: el => appended.push(el), querySelector: selector => tags[selector] || null},
    },
  };
  vm.runInNewContext(inline, sandbox);
  return {appended, tags};
};

describe('branded manifest in the initial document (ui-common#244, app-community#2107)', () => {
  it('re-applies the cached head of this host on the static tags while parsing', () => {
    const {appended, tags} = run(JSON.stringify({
      host: 'erp.example.com', manifestUrl: 'https://api.example.com/pwa/manifest.webmanifest?domain=erp.example.com',
      touchIcon: 'https://api.example.com/i.png', shortName: 'Erp', themeColor: '#112233',
    }));
    expect(appended).toEqual([]); // never a second manifest link
    expect(tags['link[rel="manifest"]'].attrs).toEqual({
      href: 'https://api.example.com/pwa/manifest.webmanifest?domain=erp.example.com', crossorigin: 'anonymous',
    });
    expect(tags['link[rel="apple-touch-icon"]'].attrs.href).toBe('https://api.example.com/i.png');
    expect(tags['meta[name="apple-mobile-web-app-title"]'].attrs.content).toBe('Erp');
    expect(tags['meta[name="theme-color"]'].attrs.content).toBe('#112233');
  });

  it('keeps the static same-origin manifest for another host, an empty cache or invalid JSON', () => {
    [JSON.stringify({host: 'other.com', manifestUrl: 'https://x/m'}), null, '{bad'].forEach(saved => {
      expect(run(saved).tags['link[rel="manifest"]'].attrs).toEqual({});
    });
  });
});
