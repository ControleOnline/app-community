import React from 'react';
import {Platform, StatusBar, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {useStore} from '@store';
import ManagerLayout from '../manager-preview/ManagerLayout';
import ActBottomTabs from './ActBottomTabs';
import {isActTabRoute} from './actTabs';

// The shared layout keeps headers and the Admin app switcher; On Act only adds its fixed tab bar.
export default function ActLayout(props) {
  const {isLogged} = useStore('auth')?.getters || {};
  const routeName = props.route?.name;
  const focused = useIsFocused();
  const showTabs = Boolean(isLogged) && isActTabRoute(routeName);

  return (
    <View style={{flex: 1, minHeight: 0}}>
      {focused && isLogged && Platform.OS !== 'web' ? <StatusBar barStyle="dark-content" /> : null}
      <View style={{flex: 1, minHeight: 0}}>
        <ManagerLayout {...props} />
      </View>
      {showTabs ? <ActBottomTabs navigation={props.navigation} activeRoute={routeName} /> : null}
    </View>
  );
}
