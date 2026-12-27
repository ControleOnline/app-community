import React from 'react';
import App from '@controleonline/ui-layout/src/react/App';
import ThemeToolsProvider from './components/theme-editor/ThemeToolsProvider';
import AppUpdateGate from './appUpdate/AppUpdateGate';

// AppUpdateGate (app-community#2258): new-version notice and minimum-version block of every app.
export default function LocalApp(){return <AppUpdateGate><ThemeToolsProvider><App /></ThemeToolsProvider></AppUpdateGate>;}
