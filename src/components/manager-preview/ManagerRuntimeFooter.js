import React from 'react';
import {Platform} from 'react-native';
import {app_type} from '@appType';
import {colors} from '../../styles/ThemeColors';
import RuntimeInfoFooter from '../../../node_modules/@controleonline/ui-common/src/react/components/RuntimeInfoFooter';
import {managerPreviewEnabled} from './model';

// Reuse the shared centered spacing; retain legacy appearance outside this preview.
export default function ManagerRuntimeFooter(props) {
  // On Act shows its version at the end of the profile instead.
  if (app_type === 'ACT') return null;
  const footerColors = Platform.OS === 'web' ? {...props.colors, footerText: colors.footerCompanyText} : props.colors;
  return <RuntimeInfoFooter {...props} colors={footerColors} appearance={managerPreviewEnabled ? 'soft' : props.appearance} />;
}
