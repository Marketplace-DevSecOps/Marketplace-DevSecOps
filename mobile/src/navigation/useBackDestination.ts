import { useCallback } from 'react';
import { BackHandler } from 'react-native';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { routeHref, type ReturnPath } from './destinations';

export function useBackDestination(fallback: ReturnPath) {
  const navigation = useNavigation();
  const back = useCallback(() => {
    if ((navigation.getState()?.index ?? 0) > 0) navigation.goBack();
    else router.replace(routeHref({ path: fallback }));
  }, [navigation, fallback]);
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if ((navigation.getState()?.index ?? 0) > 0) return false;
      router.replace(routeHref({ path: fallback }));
      return true;
    });
    return () => subscription.remove();
  }, [navigation, fallback]));
  return back;
}
