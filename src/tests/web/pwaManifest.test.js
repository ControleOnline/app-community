const {headFromManifest, manifestUrlFor} = require('../../web/pwaManifest');

describe('per-domain web app manifest (#1899)', () => {
  it('points to the API manifest of the current host', () => {
    expect(manifestUrlFor('https://api.example.com/', 'App.Example.com')).toBe(
      'https://api.example.com/pwa/manifest.webmanifest?domain=app.example.com',
    );
    expect(manifestUrlFor('', 'app.example.com')).toBe('');
    expect(manifestUrlFor('https://api.example.com', '')).toBe('');
  });

  it('takes name, theme color and the largest icon for the Home Screen', () => {
    expect(headFromManifest({
      name: 'Example Store',
      short_name: 'Example',
      theme_color: '#112233',
      icons: [
        {src: 'https://api.example.com/small', sizes: '192x192'},
        {src: 'https://api.example.com/large', sizes: '512x512'},
      ],
    })).toEqual({
      name: 'Example Store',
      shortName: 'Example',
      themeColor: '#112233',
      touchIcon: 'https://api.example.com/large',
    });
  });

  it('ignores anything that is not a usable manifest', () => {
    expect(headFromManifest(null)).toBeNull();
    expect(headFromManifest({error: 'Unknown domain.'})).toBeNull();
    expect(headFromManifest({name: 'Only name'})).toEqual({
      name: 'Only name', shortName: 'Only name', themeColor: '', touchIcon: '',
    });
  });
});
