/**
 * Static PWA files of every web front (app-community#2107). Cloudflare Pages serves index.html for any
 * missing path, so a manifest, worker or icon that is not in public/ silently becomes text/html and the
 * front is not installable. These checks keep the files and their headers in the build.
 */
const fs = require('fs');
const path = require('path');

const PUBLIC = path.resolve(__dirname, '../../../public');
const read = file => fs.readFileSync(path.join(PUBLIC, file), 'utf8');
const pngSize = file => {
  const buffer = fs.readFileSync(path.join(PUBLIC, file));
  expect(buffer.subarray(1, 4).toString()).toBe('PNG');
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
};

describe('static web app manifest (#2107)', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));

  it('is installable on its own origin with relative start_url and scope', () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.id).toBe('/');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toMatch(/^#[0-9A-F]{6}$/i);
    expect(manifest.background_color).toMatch(/^#[0-9A-F]{6}$/i);
    expect(manifest.prefer_related_applications).toBe(false);
  });

  it('declares 192/512 "any" and a 512 maskable icon that exist with those sizes', () => {
    const find = (sizes, purpose) => manifest.icons.find(icon => icon.sizes === sizes && icon.purpose === purpose);
    [['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']].forEach(([sizes, purpose]) => {
      const icon = find(sizes, purpose);
      expect(icon).toBeTruthy();
      expect(icon.type).toBe('image/png');
      expect(icon.src.startsWith('/')).toBe(true);
      const side = Number(sizes.split('x')[0]);
      expect(pngSize(icon.src.slice(1))).toEqual([side, side]);
    });
    expect(pngSize('pwa/apple-touch-icon.png')).toEqual([180, 180]);
  });
});

describe('index.html head (#2107)', () => {
  const html = read('index.html');

  it('links the same-origin manifest, the apple-touch-icon and theme-color statically', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/pwa/apple-touch-icon.png" />');
    expect(html).toMatch(/<meta name="theme-color" content="#[0-9A-Fa-f]{6}" \/>/);
  });

  it('announces a new bundle instead of reloading by itself', () => {
    expect(html).toContain("window.dispatchEvent(new Event('co-pwa-update'))");
    expect(html).toContain('window.__coPwaUpdate');
  });
});

describe('Cloudflare Pages _headers and _redirects (#2107)', () => {
  const headers = read('_headers');
  const redirects = read('_redirects');
  const block = route => {
    const lines = headers.split('\n');
    const start = lines.findIndex(line => line === route);
    expect(start).toBeGreaterThan(-1);
    const end = lines.findIndex((line, index) => index > start && !/^\s/.test(line));
    return lines.slice(start + 1, end === -1 ? undefined : end).join('\n');
  };

  it('revalidates documents, worker and manifest, and keeps hashed assets immutable', () => {
    expect(block('/*')).toContain('Cache-Control: no-cache');
    expect(block('/firebase-messaging-sw.js')).toContain('Service-Worker-Allowed: /');
    expect(block('/firebase-messaging-sw.js')).toMatch(/Content-Type: application\/javascript/);
    expect(block('/manifest.webmanifest')).toMatch(/Content-Type: application\/manifest\+json/);
    ['/_expo/static/*', '/assets/*'].forEach(route => {
      expect(block(route)).toContain('! Cache-Control');
      expect(block(route)).toContain('immutable');
    });
  });

  it('never rewrites everything to index.html (that would mask the PWA files)', () => {
    const rules = redirects.split('\n').filter(line => line.trim() && !line.startsWith('#'));
    rules.forEach(rule => {
      const [from, to] = rule.trim().split(/\s+/);
      expect(from).not.toBe('/*');
      expect(to).not.toBe('/index.html');
      expect(fs.existsSync(path.join(PUBLIC, to.slice(1)))).toBe(true);
    });
  });

  it('ships every file the service worker precaches', () => {
    const {PRECACHE_URLS} = require('../../../public/pwa-sw.js');
    PRECACHE_URLS.filter(url => url !== '/favicon.ico').forEach(url => {
      expect(fs.existsSync(path.join(PUBLIC, url.slice(1)))).toBe(true);
    });
  });
});

describe('Apache .htaccess (#2107)', () => {
  const htaccess = read('.htaccess');

  // Apache rejects a directive line with trailing text ("</IfModule># comment") and answers 500 for
  // every path of the vhost, which took dev and staging down after the PWA headers were appended.
  it('keeps every section tag alone on its line', () => {
    htaccess.split(/\r?\n/).forEach(line => {
      const trimmed = line.trim();
      if (/^<\/?\w+/.test(trimmed)) expect(trimmed).toMatch(/^<\/?[\w]+[^>]*>$/);
    });
  });

  it('declares the manifest type and the worker scope header', () => {
    expect(htaccess).toContain('AddType application/manifest+json .webmanifest');
    expect(htaccess).toContain('Header set Service-Worker-Allowed "/"');
  });
});
