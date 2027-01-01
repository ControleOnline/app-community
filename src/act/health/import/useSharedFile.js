import {useEffect} from 'react';
import {AppState} from 'react-native';
import {takeSharedFile} from '../native';

/** A file shared with On Act opens the import screen, which only shows it until the person confirms. */
export function useSharedFile(navigation) {
  useEffect(() => {
    const check = () =>
      takeSharedFile()
        .then(shared => shared && navigation.navigate('ActImportPage', {shared}))
        .catch(() => {});
    check();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') check();
    });
    return () => subscription.remove();
  }, [navigation]);
}
