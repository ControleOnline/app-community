import './src/styles/themeProvenance';
import './src/web/registerVectorIconFonts';
import './src/web/pwa';
import '@controleonline/ui-common/src/react/localStorage';
import './src/monitoring/newRelic';

import React from 'react';
import App from './src/App';
import './src/act/health/backgroundSync';
import { registerRootComponent } from 'expo';

registerRootComponent(App);
